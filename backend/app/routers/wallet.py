"""Student Academic Identity Wallet and QR Verification Portal endpoints."""

from datetime import datetime, timedelta, timezone
import hashlib
import json
import secrets
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import require_roles
from app.core.rate_limit import rate_limit
from app.core.responses import ok_response
from app.models.institution import Course, Institution
from app.models.student import Enrolment, StudentIdentity, VerificationLog
from app.models.user import User
from app.models.wallet import CorrectionRequest, VerificationToken, VerifierAccessLog
from app.services.audit_service import record_audit_event

router = APIRouter(tags=["Student Wallet & QR Verification"])

ALLOWED_CONSENT_FIELDS = {
    "full_name",
    "masked_apaar",
    "institution_name",
    "course_name",
    "branch",
    "academic_year",
    "admission_year",
    "enrolment_status",
    "apaar_verification_status",
}


class CreateQrTokenRequest(BaseModel):
    audience: str = Field(default="EMPLOYER", pattern="^(EMPLOYER|HIGHER_EDUCATION|OTHER)$")
    consented_fields: list[str] = Field(
        default_factory=lambda: [
            "full_name",
            "masked_apaar",
            "institution_name",
            "course_name",
            "branch",
            "admission_year",
            "enrolment_status",
            "apaar_verification_status",
        ]
    )
    expires_in_hours: int = Field(default=72, ge=1, le=720)


class CorrectionCreateRequest(BaseModel):
    enrolment_id: int
    requested_field: str = Field(min_length=2, max_length=64)
    requested_value: str = Field(min_length=1, max_length=255)
    notes: str = Field(min_length=3, max_length=500)


def _hash_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()


@router.get("/student/wallet")
def get_student_wallet(
    current_user: User = Depends(require_roles("STUDENT")),
    db: Session = Depends(get_db),
):
    if not current_user.student_identity_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student identity not linked.")
    identity = db.get(StudentIdentity, current_user.student_identity_id)
    if not identity:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student identity not found.")

    enr_rows = db.execute(
        select(Enrolment, Institution, Course)
        .join(Institution, Enrolment.institution_id == Institution.id)
        .join(Course, Enrolment.course_id == Course.id)
        .where(Enrolment.student_identity_id == identity.id)
        .order_by(Enrolment.admission_year.desc())
    ).all()

    tokens = db.execute(
        select(VerificationToken)
        .where(VerificationToken.student_identity_id == identity.id)
        .order_by(VerificationToken.created_at.desc())
    ).scalars().all()

    token_ids = [t.id for t in tokens]
    access_logs = []
    if token_ids:
        access_logs = db.execute(
            select(VerifierAccessLog)
            .where(VerifierAccessLog.token_id.in_(token_ids))
            .order_by(VerifierAccessLog.accessed_at.desc())
            .limit(25)
        ).scalars().all()

    corrections = db.execute(
        select(CorrectionRequest)
        .where(CorrectionRequest.student_identity_id == identity.id)
        .order_by(CorrectionRequest.created_at.desc())
    ).scalars().all()

    verification_logs = db.execute(
        select(VerificationLog)
        .where(VerificationLog.student_identity_id == identity.id)
        .order_by(VerificationLog.attempted_at.desc())
        .limit(20)
    ).scalars().all()

    return ok_response(
        {
            "identity": {
                "id": identity.id,
                "masked_apaar": identity.masked_apaar,
                "full_name": identity.full_name,
                "dob": identity.dob.isoformat(),
                "gender": identity.gender,
                "contact_info": identity.contact_info or "Not provided",
                "apaar_verification_status": identity.apaar_verification_status,
                "verification_source": identity.verification_source,
            },
            "enrolments": [
                {
                    "id": e.id,
                    "institution_name": i.name,
                    "aicte_code": i.aicte_code,
                    "state": i.state,
                    "course_name": c.course_name,
                    "branch": c.branch,
                    "degree_level": c.degree_level,
                    "academic_year": e.academic_year,
                    "admission_year": e.admission_year,
                    "current_semester": e.current_semester,
                    "admission_date": e.admission_date.isoformat(),
                    "enrolment_status": e.enrolment_status,
                    "institution_student_id": e.institution_student_id,
                    "admission_category": e.admission_category,
                    "seat_category": e.seat_category,
                    "is_supernumerary": e.is_supernumerary,
                    "is_nri": e.is_nri,
                    "is_oci": e.is_oci,
                    "is_foreign_national": e.is_foreign_national,
                }
                for e, i, c in enr_rows
            ],
            "verification_logs": [
                {
                    "id": vl.id,
                    "provider_name": vl.provider_name,
                    "is_mock": vl.is_mock,
                    "outcome": vl.outcome,
                    "details": json.loads(vl.details_json),
                    "attempted_at": vl.attempted_at.isoformat(),
                }
                for vl in verification_logs
            ],
            "qr_tokens": [
                {
                    "id": t.id,
                    "token_preview": t.token_preview,
                    "audience": t.audience,
                    "consented_fields": json.loads(t.consented_fields_json),
                    "expires_at": t.expires_at.isoformat(),
                    "revoked_at": t.revoked_at.isoformat() if t.revoked_at else None,
                    "created_at": t.created_at.isoformat(),
                }
                for t in tokens
            ],
            "verification_activity": [
                {
                    "id": log.id,
                    "verifier_label": log.verifier_label,
                    "accessed_fields": json.loads(log.accessed_fields_json),
                    "accessed_at": log.accessed_at.isoformat(),
                }
                for log in access_logs
            ],
            "correction_requests": [
                {
                    "id": cr.id,
                    "requested_field": cr.requested_field,
                    "requested_value": cr.requested_value,
                    "notes": cr.notes,
                    "status": cr.status,
                    "reviewer_notes": cr.reviewer_notes,
                    "created_at": cr.created_at.isoformat(),
                }
                for cr in corrections
            ],
            "wallet_notice": (
                "VIDYA-SETU Academic Identity Wallet provides selective record sharing for AICTE-tracked "
                "enrolments and complements—never replaces—DigiLocker or the official APAAR ecosystem."
            ),
        }
    )


@router.post("/student/qr-tokens", status_code=status.HTTP_201_CREATED)
def generate_qr_token(
    payload: CreateQrTokenRequest,
    current_user: User = Depends(require_roles("STUDENT")),
    db: Session = Depends(get_db),
):
    if not current_user.student_identity_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student identity not linked.")

    filtered_fields = [f for f in payload.consented_fields if f in ALLOWED_CONSENT_FIELDS]
    if not filtered_fields:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Select at least one valid field to share.",
        )

    raw_token = secrets.token_urlsafe(24)
    token_obj = VerificationToken(
        student_identity_id=current_user.student_identity_id,
        token_hash=_hash_token(raw_token),
        token_preview=raw_token[:8] + "...",
        audience=payload.audience,
        consented_fields_json=json.dumps(filtered_fields),
        expires_at=datetime.now(timezone.utc) + timedelta(hours=payload.expires_in_hours),
    )
    db.add(token_obj)
    db.flush()

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="VERIFICATION_TOKEN",
        entity_id=token_obj.id,
        action="QR_TOKEN_GENERATED",
        reason=f"Student generated verification QR token for {payload.audience}.",
        new_value={"audience": payload.audience, "fields": filtered_fields},
    )
    db.commit()

    return ok_response(
        {
            "id": token_obj.id,
            "raw_token": raw_token,
            "verification_path": f"/?verify={raw_token}",
            "audience": token_obj.audience,
            "consented_fields": filtered_fields,
            "expires_at": token_obj.expires_at.isoformat(),
        }
    )


@router.delete("/student/qr-tokens/{token_id}")
def revoke_qr_token(
    token_id: int,
    current_user: User = Depends(require_roles("STUDENT")),
    db: Session = Depends(get_db),
):
    token_obj = db.get(VerificationToken, token_id)
    if not token_obj or token_obj.student_identity_id != current_user.student_identity_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Verification token not found.")
    token_obj.revoked_at = datetime.now(timezone.utc)
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="VERIFICATION_TOKEN",
        entity_id=token_obj.id,
        action="QR_TOKEN_REVOKED",
        reason="Student revoked verification QR token.",
    )
    db.commit()
    return ok_response({"id": token_obj.id, "revoked_at": token_obj.revoked_at.isoformat()})


@router.post("/student/qr-tokens/revoke-all")
def revoke_all_qr_tokens(
    current_user: User = Depends(require_roles("STUDENT")),
    db: Session = Depends(get_db),
):
    if not current_user.student_identity_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Student identity not linked.")
    now = datetime.now(timezone.utc)
    active_tokens = db.execute(
        select(VerificationToken).where(
            VerificationToken.student_identity_id == current_user.student_identity_id,
            VerificationToken.revoked_at.is_(None),
        )
    ).scalars().all()
    for t in active_tokens:
        t.revoked_at = now
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="VERIFICATION_TOKEN",
        entity_id=f"STUDENT:{current_user.student_identity_id}",
        action="ALL_QR_TOKENS_REVOKED",
        reason=f"Student revoked all {len(active_tokens)} active verification QR token(s).",
    )
    db.commit()
    return ok_response({"revoked_count": len(active_tokens)})


@router.post("/student/corrections", status_code=status.HTTP_201_CREATED)
def submit_correction_request(
    payload: CorrectionCreateRequest,
    current_user: User = Depends(require_roles("STUDENT")),
    db: Session = Depends(get_db),
):
    enrolment = db.get(Enrolment, payload.enrolment_id)
    if not enrolment or enrolment.student_identity_id != current_user.student_identity_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Enrolment record not found.")

    req = CorrectionRequest(
        student_identity_id=current_user.student_identity_id,
        enrolment_id=enrolment.id,
        requested_field=payload.requested_field.strip(),
        requested_value=payload.requested_value.strip(),
        notes=payload.notes.strip(),
    )
    db.add(req)
    db.commit()
    return ok_response({"id": req.id, "status": req.status})


@router.get("/verify/{raw_token}", dependencies=[Depends(rate_limit(60, 60, "public_verify"))])
def verify_student_token(
    raw_token: str,
    verifier_label: str = Query(default="Authorized External Verifier", max_length=120),
    db: Session = Depends(get_db),
):
    """Public/External Verifier endpoint resolving strictly consented fields for an opaque QR token."""
    token_obj = db.execute(
        select(VerificationToken).where(VerificationToken.token_hash == _hash_token(raw_token.strip()))
    ).scalar_one_or_none()

    if not token_obj:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invalid verification token.")
    if token_obj.revoked_at is not None:
        raise HTTPException(
            status_code=status.HTTP_410_GONE,
            detail="This verification QR token has been revoked by the student.",
        )
    exp = token_obj.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(status_code=status.HTTP_410_GONE, detail="This verification QR token has expired.")

    identity = db.get(StudentIdentity, token_obj.student_identity_id)
    enr_row = db.execute(
        select(Enrolment, Institution, Course)
        .join(Institution, Enrolment.institution_id == Institution.id)
        .join(Course, Enrolment.course_id == Course.id)
        .where(Enrolment.student_identity_id == identity.id)
        .order_by(Enrolment.admission_year.desc())
        .limit(1)
    ).first()

    consented = set(json.loads(token_obj.consented_fields_json))
    full_map = {
        "full_name": identity.full_name,
        "masked_apaar": identity.masked_apaar,
        "apaar_verification_status": identity.apaar_verification_status,
        "institution_name": enr_row[1].name if enr_row else "",
        "course_name": enr_row[2].course_name if enr_row else "",
        "branch": enr_row[2].branch if enr_row else "",
        "academic_year": enr_row[0].academic_year if enr_row else "",
        "admission_year": enr_row[0].admission_year if enr_row else None,
        "enrolment_status": enr_row[0].enrolment_status if enr_row else "",
    }
    disclosed = {k: v for k, v in full_map.items() if k in consented}
    status_note = "APAAR verification status was not shared."
    if "apaar_verification_status" in disclosed:
        status_note = (
            "Verified against official APAAR/ABC registry."
            if disclosed["apaar_verification_status"] == "VERIFIED_OFFICIAL"
            else "Official APAAR verification is unconfirmed."
        )

    log = VerifierAccessLog(
        token_id=token_obj.id,
        verifier_label=verifier_label.strip() or "External Verifier",
        accessed_fields_json=json.dumps(sorted(disclosed.keys())),
    )
    db.add(log)
    db.commit()

    return ok_response(
        {
            "verified_record": True,
            "audience": token_obj.audience,
            "expires_at": token_obj.expires_at.isoformat(),
            "disclosed_fields": disclosed,
            "apaar_status_note": status_note,
        }
    )
