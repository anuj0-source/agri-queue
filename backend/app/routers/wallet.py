import json
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import require_roles
from app.core.responses import ok_response
from app.models.institution import Course, Institution
from app.models.student import Enrolment, StudentIdentity
from app.models.user import User
from app.models.wallet import CorrectionRequest
from app.services.admissions import notify, study_year
from app.services.corrections import parse_correction_dob

router = APIRouter(tags=["Student Wallet"])
class CorrectionCreateRequest(BaseModel):
    enrolment_id: int
    requested_field: str = Field(min_length=2, max_length=64)
    requested_value: str = Field(min_length=1, max_length=255)
    notes: str = Field(min_length=3, max_length=500)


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
        .order_by((Enrolment.enrolment_status == "ACTIVE").desc(), Enrolment.admission_date.desc())
    ).all()

    corrections = db.execute(
        select(CorrectionRequest)
        .where(CorrectionRequest.student_identity_id == identity.id)
        .order_by(CorrectionRequest.created_at.desc())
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
            },
            "enrolments": [
                {
                    "id": e.id, "institution_id": i.id,
                    "branches": list(db.scalars(select(Course.branch).where(Course.institution_id==i.id,
                       Course.course_name==c.course_name,Course.academic_year==e.academic_year,Course.id!=c.id))),
                    "institution_name": i.name,
                    "aicte_code": i.aicte_code,
                    "state": i.state,
                    "course_name": c.course_name,
                    "branch": c.branch,
                    "degree_level": c.degree_level,
                    "academic_year": e.academic_year,
                    "admission_year": e.admission_year,
                    "current_semester": e.current_semester,
                    "study_year": study_year(e),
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
            "correction_requests": [
                {
                    "id": cr.id, "enrolment_id": cr.enrolment_id,
                    "requested_field": cr.requested_field,
                    "requested_value": cr.requested_value,
                    "notes": cr.notes,
                    "status": cr.status,
                    "reviewer_notes": cr.reviewer_notes,
                    "created_at": cr.created_at.isoformat(),
                }
                for cr in corrections
            ],
        }
    )


@router.post("/student/corrections", status_code=status.HTTP_201_CREATED)
def submit_correction_request(
    payload: CorrectionCreateRequest,
    current_user: User = Depends(require_roles("STUDENT")),
    db: Session = Depends(get_db),
):
    enrolment = db.get(Enrolment, payload.enrolment_id)
    if not enrolment or enrolment.student_identity_id != current_user.student_identity_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Enrolment record not found.")

    if enrolment.enrolment_status in ("REMOVED","TRANSFERRED"):
        raise HTTPException(409, "This enrolment has been archived.")
    field = payload.requested_field.strip()
    value = payload.requested_value.strip()
    if field not in ("dob", "full_name", "branch") or len(value)<2:
        raise HTTPException(422, "Choose a valid correction and value.")
    if field == "dob":
        parsed = parse_correction_dob(value)
        if parsed >= enrolment.admission_date:
            raise HTTPException(422,"Birth date must precede admission.")
        value = parsed.isoformat()
    if field == "full_name" and len(value)>200:
        raise HTTPException(422,"Name cannot exceed 200 characters.")
    if field=="branch" and not db.scalar(select(Course.id).where(
            Course.institution_id==enrolment.institution_id,Course.course_name==enrolment.course.course_name,
            Course.academic_year==enrolment.academic_year,Course.branch==value,Course.id!=enrolment.course_id)):
        raise HTTPException(422,"Select a different approved branch from this programme.")
    req = CorrectionRequest(
        student_identity_id=current_user.student_identity_id,
        enrolment_id=enrolment.id,
        requested_field=field,
        requested_value=value,
        notes=payload.notes.strip(),
    )
    db.add(req)
    db.flush()
    notify(db, "CORRECTION", f"Review a correction request for {enrolment.institution_student_id}.", institution=enrolment.institution_id, target=f"correction:{req.id}")
    db.commit()
    return ok_response({"id": req.id, "status": req.status})

