"""Enrolment-scoped local checks. These routes never modify official identity status."""
from hashlib import sha256
import json
from typing import Literal
from fastapi import APIRouter, Depends, Form, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from sqlalchemy.orm.exc import StaleDataError
from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import require_roles
from app.core.rate_limit import rate_limit
from app.core.responses import ok_response
from app.integrations.apaar_provider import MockAPAARProvider
from app.models.document import CardReview
from app.models.student import DuplicateFlag, Enrolment, utc_now
from app.services.audit_service import record_audit_event
from app.services.anomaly_service import flag_card_mismatch
from app.services.card_ocr import compare_card, read_card

router = APIRouter(prefix="/documents", tags=["Local card review"])
student = require_roles("STUDENT")
institution = require_roles("INSTITUTION_ADMIN")
readers = require_roles("STUDENT", "INSTITUTION_ADMIN", "AICTE_ADMIN")
PENDING = {"AWAITING_REVIEW", "MISMATCH_FLAGGED", "INCOMPLETE"}


def scoped(db, actor, enrolment_id):
    e = db.get(Enrolment, enrolment_id)
    if not e or (actor.role == "STUDENT" and actor.student_identity_id != e.student_identity_id) or (
        actor.role == "INSTITUTION_ADMIN" and actor.institution_id != e.institution_id
    ):
        raise HTTPException(404, "Enrolment not found.")
    if e.institution.approval_status != "APPROVED":
        raise HTTPException(403, "Institution approval required.")
    return e


def snapshot(e):
    s = e.student_identity
    return sha256(json.dumps([s.apaar_id, s.full_name, str(s.dob), e.submitted_name,
                              str(e.submitted_dob), e.institution_id]).encode()).hexdigest()


def sandbox(db, e):
    if get_settings().APAAR_PROVIDER_MODE.lower() not in ("mock", "sandbox"):
        return "DISABLED"
    result = MockAPAARProvider(db=db).verify_identity(
        e.student_identity.apaar_id, e.submitted_name, e.submitted_dob)
    return {"MOCK_SANDBOX_MATCH": "SANDBOX_MATCHED", "MOCK_MISMATCH": "MISMATCH_FLAGGED"}.get(
        result.outcome, "NO_SANDBOX_RECORD")


def has_duplicate(db, e):
    return db.scalar(select(DuplicateFlag.id).where(
        or_(DuplicateFlag.primary_enrolment_id == e.id, DuplicateFlag.conflicting_enrolment_id == e.id),
        DuplicateFlag.investigation_status != "RESOLVED_VALID")) is not None


def describe(db, e, review):
    state = review.status if review else "NOT_SUBMITTED"
    if review and state != "WITHDRAWN" and snapshot(e) != review.snapshot:
        state = "RESUBMIT_REQUIRED"
    return dict(enrolment_id=e.id, student=e.submitted_name, student_id=e.institution_student_id,
                institution=e.institution.name, masked_apaar=e.student_identity.masked_apaar,
                official=e.student_identity.apaar_verification_status,
                sandbox=sandbox(db, e), duplicate=has_duplicate(db, e),
                status=state, checks=review.checks if review else {},
                version=review.version if review else 0, reason=review.reason if review else None,
                pending=bool(review and review.status in PENDING))


def save(db, actor, review, action):
    try:
        db.flush()
        if action == "CARD_SUBMITTED_WITH_CONSENT" and review.status == "MISMATCH_FLAGGED":
            flag_card_mismatch(db, db.get(Enrolment, review.enrolment_id),
                               review.id, review.version, review.checks)
        record_audit_event(db, actor_user_id=actor.id, actor_role=actor.role,
                           entity_type="CARD_REVIEW", entity_id=review.id, action=action,
                           reason=review.reason or action,
                           new_value={"enrolment_id": review.enrolment_id, "status": review.status,
                                      "checks": review.checks, "version": review.version})
        db.commit()
    except (IntegrityError, StaleDataError):
        db.rollback()
        raise HTTPException(409, "Record changed. Refresh and try again.") from None


@router.get("")
def reviews(response: Response, actor=Depends(readers), db: Session = Depends(get_db)):
    response.headers["Cache-Control"] = "no-store"
    stmt = select(Enrolment, CardReview).outerjoin(CardReview, CardReview.enrolment_id == Enrolment.id)
    if actor.role == "STUDENT":
        stmt = stmt.where(Enrolment.student_identity_id == actor.student_identity_id)
    else:
        stmt = stmt.where(CardReview.id.is_not(None), CardReview.status != "WITHDRAWN")
        if actor.role == "INSTITUTION_ADMIN":
            stmt = stmt.where(Enrolment.institution_id == actor.institution_id)
    return ok_response([describe(db, e, r) for e, r in db.execute(stmt.order_by(CardReview.submitted_at.desc()))])


@router.get("/{enrolment_id}/sandbox")
def check_registry(enrolment_id: int, actor=Depends(readers), db: Session = Depends(get_db)):
    e = scoped(db, actor, enrolment_id)
    return ok_response({"sandbox": sandbox(db, e), "official_verification": False})


@router.post("/{enrolment_id}", dependencies=[Depends(rate_limit(10, 60, "card_ocr"))])
def upload(enrolment_id: int, file: UploadFile, consent: bool = Form(False),
           actor=Depends(student), db: Session = Depends(get_db)):
    e = scoped(db, actor, enrolment_id)
    if not consent:
        raise HTTPException(400, "Consent is required to process and share the card for review.")
    r = db.scalar(select(CardReview).filter_by(enrolment_id=e.id))
    if r and r.status in PENDING:
        raise HTTPException(409, "Withdraw the pending submission before replacing it.")
    if r and r.status == "INSTITUTION_VERIFIED" and r.snapshot == snapshot(e):
        raise HTTPException(409, "This enrolment has already been reviewed.")
    limit = 5 * 1024 * 1024
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise HTTPException(413, "Card exceeds 5 MB.")
    try:
        text, preview = read_card(data)
    except (RuntimeError, ValueError) as exc:
        raise HTTPException(503 if isinstance(exc, RuntimeError) else 422, str(exc)) from None
    s = e.student_identity
    checks = compare_card(text, s.apaar_id, e.submitted_name, e.submitted_dob)
    if s.dob != e.submitted_dob or s.full_name.casefold().split() != e.submitted_name.casefold().split():
        checks["identity"] = "MISMATCH"
    if not r:
        r = CardReview(enrolment_id=e.id)
        db.add(r)
    r.checks, r.preview, r.snapshot = checks, preview, snapshot(e)
    r.submitted_at, r.reviewer_id, r.reviewed_at, r.reason = utc_now(), None, None, None
    r.status = ("MISMATCH_FLAGGED" if "MISMATCH" in checks.values() else
                "AWAITING_REVIEW" if set(checks.values()) == {"MATCH"} else "INCOMPLETE")
    save(db, actor, r, "CARD_SUBMITTED_WITH_CONSENT")
    return ok_response(describe(db, e, r))


def pending(db, enrolment_id, version):
    r = db.scalar(select(CardReview).filter_by(enrolment_id=enrolment_id))
    if not r or r.status not in PENDING or r.version != version:
        raise HTTPException(409, "This submission is no longer current. Refresh the list.")
    return r


@router.delete("/{enrolment_id}")
def withdraw(enrolment_id: int, version: int, actor=Depends(student), db: Session = Depends(get_db)):
    e = db.get(Enrolment, enrolment_id)
    if not e or actor.student_identity_id != e.student_identity_id:
        raise HTTPException(404, "Enrolment not found.")
    r = pending(db, enrolment_id, version)
    r.status, r.preview, r.checks = "WITHDRAWN", None, {}
    save(db, actor, r, "CARD_CONSENT_WITHDRAWN")
    return ok_response({"status": r.status})


@router.get("/{enrolment_id}/preview")
def preview(enrolment_id: int, version: int, actor=Depends(institution), db: Session = Depends(get_db)):
    e = scoped(db, actor, enrolment_id)
    r = pending(db, e.id, version)
    data = r.preview
    save(db, actor, r, "CARD_PREVIEW_ACCESSED")
    return Response(data, media_type="image/jpeg", headers={"Cache-Control": "no-store"})


class Decision(BaseModel):
    version: int
    decision: Literal["APPROVE", "REJECT"]
    reason: str = Field(min_length=3, max_length=200, pattern=r"\S")


@router.patch("/{enrolment_id}")
def decide(enrolment_id: int, body: Decision, actor=Depends(institution), db: Session = Depends(get_db)):
    e = scoped(db, actor, enrolment_id)
    r = pending(db, e.id, body.version)
    if body.decision == "APPROVE":
        if (r.status != "AWAITING_REVIEW" or r.snapshot != snapshot(e) or has_duplicate(db, e)
                or sandbox(db, e) == "MISMATCH_FLAGGED"
                or e.student_identity.apaar_verification_status == "MISMATCH_FLAGGED"):
            raise HTTPException(409, "Resolve mismatches, stale data or duplicate flags before approval.")
        r.status = "INSTITUTION_VERIFIED"
    else:
        r.status = "REJECTED"
    r.preview, r.reason, r.reviewed_at, r.reviewer_id = None, body.reason.strip(), utc_now(), actor.id
    save(db, actor, r, "CARD_" + r.status)
    return ok_response(describe(db, e, r))
