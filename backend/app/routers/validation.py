"""APAAR validation and duplicate investigation endpoints."""

import json
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import require_roles
from app.core.responses import ok_response
from app.models.institution import Course, Institution
from app.models.student import DuplicateFlag, Enrolment, StudentIdentity
from app.models.user import User
from app.models.audit import AuditEvent
from app.services.admissions import notify
from app.schemas.student import ApaarFormatRequest, DuplicateResolutionRequest
from app.services.apaar_validation import validate_apaar_format
from app.services.audit_service import record_audit_event

router = APIRouter(prefix="/validation", tags=["APAAR Validation & Duplicates"])


@router.post("/apaar/check-format")
def check_apaar_format(payload: ApaarFormatRequest):
    """Level 1 format validation utility."""
    res = validate_apaar_format(payload.apaar_id)
    return ok_response(
        {
            "is_valid": res.is_valid,
            "error_message": res.error_message,
            "authenticity_disclaimer": res.authenticity_disclaimer,
        }
    )


def _describe_enrolment(db: Session, enrolment_id: int, mask_institution: bool = False) -> dict:
    enr = db.get(Enrolment, enrolment_id)
    if not enr:
        return {}
    inst = db.get(Institution, enr.institution_id)
    course = db.get(Course, enr.course_id)
    return {
        "enrolment_id": enr.id,
        "institution_id": None if mask_institution else enr.institution_id,
        "institution_name": "Another AICTE-Registered Institution" if mask_institution else (inst.name if inst else ""),
        "course_name": f"{course.course_name} ({course.branch})" if course else "",
        "student_name": "Restricted" if mask_institution else enr.submitted_name,
        "admission_year": enr.admission_year,
        "admission_date": enr.admission_date.isoformat(),
        "enrolment_status": enr.enrolment_status,
    }


def _referrals(institution_id: int):
    return select(AuditEvent.entity_id).join(User, User.id == AuditEvent.actor_user_id).where(
        User.institution_id == institution_id, AuditEvent.entity_type == "DUPLICATE_FLAG",
        AuditEvent.action == "REFERRED_TO_AICTE",
    )


@router.post("/duplicates/{flag_id}/refer")
def refer_duplicate(flag_id: int, actor: User = Depends(require_roles("INSTITUTION_ADMIN")),
                    db: Session = Depends(get_db)):
    flag = db.scalar(select(DuplicateFlag).where(DuplicateFlag.id == flag_id).with_for_update())
    local = db.scalar(select(Enrolment).where(
        Enrolment.id.in_([flag.primary_enrolment_id, flag.conflicting_enrolment_id]),
        Enrolment.institution_id == actor.institution_id,
    )) if flag else None
    if not local:
        raise HTTPException(404, "No matching flag for your institution.")
    if flag.investigation_status != "OPEN":
        raise HTTPException(409, "AICTE has already reviewed this flag.")
    if not db.scalar(_referrals(actor.institution_id).where(AuditEvent.entity_id == str(flag.id))):
        record_audit_event(db, actor_user_id=actor.id, actor_role=actor.role,
                           entity_type="DUPLICATE_FLAG", entity_id=flag.id,
                           action="REFERRED_TO_AICTE", reason="Institution requested regulatory review")
        notify(db, "REFERRAL", f"{local.institution.name} requested review of flag #{flag.id} "
               f"for APAAR {flag.masked_apaar}.",target=f"flag:{flag.id}")
        notify(db, "SYNC", "", institution=actor.institution_id)
        db.commit()
    return ok_response({"id": flag.id, "referred": True})


@router.get("/duplicates")
def list_duplicate_flags(
    investigation_status: str | None = Query(default=None),
    flag_type: str | None = Query(default=None),
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    stmt = select(DuplicateFlag).order_by(DuplicateFlag.created_at.desc())
    if investigation_status:
        stmt = stmt.where(DuplicateFlag.investigation_status == investigation_status.upper())
    if flag_type:
        stmt = stmt.where(DuplicateFlag.flag_type == flag_type.upper())

    flags = db.execute(stmt).scalars().all()
    referred = set(db.scalars(_referrals(current_user.institution_id))) if current_user.role == "INSTITUTION_ADMIN" else set()
    items = []
    for f in flags:
        primary = db.get(Enrolment, f.primary_enrolment_id)
        conflict = db.get(Enrolment, f.conflicting_enrolment_id)
        if not primary or not conflict:
            continue

        if current_user.role == "INSTITUTION_ADMIN":
            inst_id = current_user.institution_id
            if primary.institution_id != inst_id and conflict.institution_id != inst_id:
                continue
            primary_desc = _describe_enrolment(
                db, primary.id, mask_institution=(primary.institution_id != inst_id)
            )
            conflict_desc = _describe_enrolment(
                db, conflict.id, mask_institution=(conflict.institution_id != inst_id)
            )
        else:
            primary_desc = _describe_enrolment(db, primary.id, mask_institution=False)
            conflict_desc = _describe_enrolment(db, conflict.id, mask_institution=False)

        items.append(
            {
                "id": f.id,
                "masked_apaar": f.masked_apaar,
                "flag_type": f.flag_type,
                "severity": f.severity,
                "reason": f.reason,
                "investigation_status": f.investigation_status,
                "referred": str(f.id) in referred,
                "investigator_notes": f.investigator_notes if current_user.role == "AICTE_ADMIN" else None,
                "primary_enrolment": primary_desc,
                "conflicting_enrolment": conflict_desc,
                "created_at": f.created_at.isoformat(),
            }
        )

    return ok_response(items)


@router.patch("/duplicates/{flag_id}")
def resolve_duplicate_flag(
    flag_id: int,
    payload: DuplicateResolutionRequest,
    current_user: User = Depends(require_roles("AICTE_ADMIN")),
    db: Session = Depends(get_db),
):
    flag = db.get(DuplicateFlag, flag_id)
    if not flag:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Duplicate flag not found.")

    notes = payload.investigator_notes.strip()
    if len(notes) < 3 or (payload.request_clarification and payload.investigation_status != "UNDER_REVIEW"):
        raise HTTPException(422, "Provide review notes and use Under review for clarification requests.")
    prev = {"investigation_status": flag.investigation_status}
    flag.investigation_status = payload.investigation_status
    flag.investigator_notes = payload.investigator_notes.strip()
    flag.resolved_by_user_id = current_user.id
    institutions = db.scalars(select(Enrolment.institution_id).where(
        Enrolment.id.in_([flag.primary_enrolment_id, flag.conflicting_enrolment_id])
    ).distinct()).all()
    for institution in institutions:
        from app.routers.workflows import request_case
        if payload.request_clarification or flag.investigation_status == "CONFIRMED_DUPLICATE":
            request_case(db,current_user,"FLAG",flag.id,institution,f"Flag #{flag.id} · APAAR {flag.masked_apaar}",
                         notes if payload.request_clarification else "Duplicate confirmed. Review your admission, correct it if needed and report the outcome.")
        else:
            notify(db, "FLAG_DECISION", f"Flag #{flag.id} · APAAR {flag.masked_apaar} · "
                   f"{flag.investigation_status.replace('_', ' ').lower()}", institution=institution,target=f"flag:{flag.id}")

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="DUPLICATE_FLAG",
        entity_id=flag.id,
        action="CLARIFICATION_REQUESTED" if payload.request_clarification else "DUPLICATE_FLAG_REVIEWED",
        reason=payload.investigator_notes.strip(),
        previous_value=prev,
        new_value={"investigation_status": flag.investigation_status},
    )
    db.commit()
    return ok_response(
        {
            "id": flag.id,
            "investigation_status": flag.investigation_status,
            "investigator_notes": flag.investigator_notes,
        }
    )
