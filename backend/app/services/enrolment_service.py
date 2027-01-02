"""Unified student enrolment, validation, and status update service."""

from dataclasses import dataclass
from datetime import date
from typing import Any
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.security import hash_apaar_id, mask_apaar_id
from app.models.institution import Course, Institution
from app.models.student import Enrolment, StudentIdentity
from app.models.user import User
from app.services.apaar_validation import validate_apaar_format
from app.services.admissions import admission_changed, study_year
from app.services.audit_service import record_audit_event
from app.services.duplicate_service import detect_and_flag_duplicates
from app.services.intake_service import compute_course_intake_status


class EnrolmentValidationError(ValueError):
    """Domain validation error during enrolment creation or update."""

    def __init__(self, message: str, code: str = "VALIDATION_ERROR") -> None:
        super().__init__(message)
        self.code = code


@dataclass
class EnrolmentOutcome:
    enrolment: Enrolment
    identity: StudentIdentity
    duplicate_flags_created: int
    intake_warning: bool
    intake_summary: dict[str, Any]
    activation_email: str


def serialize_enrolment(enrolment: Enrolment, identity: StudentIdentity, institution: Institution, course: Course) -> dict[str, Any]:
    """Serialize an enrolment record with masked APAAR ID for privacy protection."""
    return {
        "id": enrolment.id,
        "student_identity_id": identity.id,
        "masked_apaar": identity.masked_apaar,
        "full_name": enrolment.submitted_name,
        "canonical_name": identity.full_name,
        "dob": enrolment.submitted_dob.isoformat(),
        "gender": identity.gender,
        "institution_id": institution.id,
        "institution_name": institution.name,
        "aicte_code": institution.aicte_code,
        "course_id": course.id,
        "course_name": course.course_name,
        "branch": course.branch,
        "institution_student_id": enrolment.institution_student_id,
        "academic_year": enrolment.academic_year,
        "admission_year": enrolment.admission_year,
        "study_year": study_year(enrolment),
        "current_semester": enrolment.current_semester,
        "enrolment_status": enrolment.enrolment_status,
        "admission_date": enrolment.admission_date.isoformat(),
        "admission_category": enrolment.admission_category,
        "seat_category": enrolment.seat_category,
        "is_supernumerary": enrolment.is_supernumerary,
        "is_nri": enrolment.is_nri,
        "is_oci": enrolment.is_oci,
        "is_foreign_national": enrolment.is_foreign_national,
        "validation_status": enrolment.validation_status,
        "mismatch_notes": enrolment.mismatch_notes,
        "created_at": enrolment.created_at.isoformat(),
        "updated_at": enrolment.updated_at.isoformat(),
    }


def create_enrolment_record(
    db: Session,
    *,
    actor: User,
    institution: Institution,
    course: Course,
    apaar_id: str,
    full_name: str,
    dob: date,
    gender: str | None,
    contact_info: str | None,
    institution_student_id: str,
    academic_year: str,
    admission_year: int,
    current_semester: int,
    enrolment_status: str,
    admission_date: date,
    admission_category: str,
    seat_category: str,
    is_supernumerary: bool,
    is_nri: bool,
    is_oci: bool,
    is_foreign_national: bool,
    batch_id: int | None = None,
    email: str | None = None,
) -> EnrolmentOutcome:
    """Validate, check duplicates/intake, store enrolment, and log audit event."""
    if enrolment_status == "COMPLETED":
        raise EnrolmentValidationError("Use Student history to check graduation eligibility and issue the award.")
    if institution.approval_status == "SUSPENDED":
        raise EnrolmentValidationError(
            "Institution access is currently SUSPENDED by AICTE.", code="INSTITUTION_SUSPENDED"
        )
    if course.institution_id != institution.id:
        raise EnrolmentValidationError(
            "Selected course does not belong to the target institution.", code="COURSE_MISMATCH"
        )

    fmt = validate_apaar_format(apaar_id)
    if not fmt.is_valid:
        raise EnrolmentValidationError(fmt.error_message or "Invalid APAAR ID.", code="INVALID_APAAR_FORMAT")

    apaar_digest = hash_apaar_id(fmt.normalized_apaar)
    identity = db.execute(
        select(StudentIdentity).where(StudentIdentity.apaar_hash == apaar_digest)
    ).scalar_one_or_none()

    if not identity:
        identity = StudentIdentity(
            apaar_id=fmt.normalized_apaar,
            apaar_hash=apaar_digest,
            masked_apaar=mask_apaar_id(fmt.normalized_apaar),
            full_name=full_name.strip(),
            dob=dob,
            gender=gender,
            contact_info=contact_info,
        )
        db.add(identity)
        db.flush()

    from app.routers.accounts import provision
    new_user = provision(db, identity)

    # Reject exact duplicate submission for the same student, institution, course, and academic year
    exact_existing = db.execute(
        select(Enrolment).where(
            Enrolment.student_identity_id == identity.id,
            Enrolment.institution_id == institution.id,
            Enrolment.course_id == course.id,
            Enrolment.academic_year == academic_year,
        )
    ).scalar_one_or_none()
    if exact_existing:
        raise EnrolmentValidationError(
            f"Duplicate submission: student with APAAR {identity.masked_apaar} is already enrolled "
            f"in {course.course_name} ({course.branch}) for {academic_year}.",
            code="DUPLICATE_SUBMISSION",
        )

    effective_supernumerary = bool(
        is_supernumerary or is_nri or is_oci or is_foreign_national or seat_category.upper() != "REGULAR"
    )

    enrolment = Enrolment(
        student_identity_id=identity.id,
        institution_id=institution.id,
        course_id=course.id,
        institution_student_id=institution_student_id.strip(),
        academic_year=academic_year.strip(),
        admission_year=admission_year,
        current_semester=current_semester,
        enrolment_status=enrolment_status,
        admission_date=admission_date,
        admission_category=admission_category.upper(),
        seat_category=seat_category.upper(),
        is_supernumerary=effective_supernumerary,
        is_nri=is_nri,
        is_oci=is_oci,
        is_foreign_national=is_foreign_national,
        submitted_name=full_name.strip(),
        submitted_dob=dob,
        validation_status="VALID",
        batch_id=batch_id,
    )
    db.add(enrolment)
    db.flush()


    # Level 2 & Cross-institution duplicate detection
    flags = detect_and_flag_duplicates(
        db,
        identity=identity,
        new_enrolment=enrolment,
        submitted_name=full_name.strip(),
        submitted_dob=dob,
    )

    # Approved intake check
    intake_summary = admission_changed(db, enrolment, flags=flags)
    intake_warning = enrolment.enrolment_status == "ACTIVE" and intake_summary["potential_excess"] > 0

    notes: list[str] = []
    if flags:
        enrolment.validation_status = "WARNING_DUPLICATE"
        notes.append(f"{len(flags)} duplicate/consistency flag(s) generated for regulatory review.")
    elif intake_warning:
        enrolment.validation_status = "WARNING_INTAKE_EXCESS"
        notes.append(
            f"Course enrolment ({intake_summary['actual_enrolment']}) exceeds permitted intake "
            f"({intake_summary['total_permitted_seats']}) by {intake_summary['potential_excess']}."
        )

    if notes:
        enrolment.mismatch_notes = " | ".join(notes)

    record_audit_event(
        db,
        actor_user_id=actor.id,
        actor_role=actor.role,
        entity_type="ENROLMENT",
        entity_id=enrolment.id,
        action="ENROLMENT_CREATED",
        reason=f"Student enrolment recorded for {course.course_name} ({course.branch}) {academic_year}.",
        previous_value=None,
        new_value={
            "masked_apaar": identity.masked_apaar,
            "current_semester": enrolment.current_semester,
            "institution_id": institution.id,
            "course_id": course.id,
            "enrolment_status": enrolment.enrolment_status,
            "validation_status": enrolment.validation_status,
        },
    )
    db.flush()

    mail_status = "existing" if not new_user else "manual"
    if new_user and email and enrolment.enrolment_status in ("ACTIVE", "COMPLETED"):
        from app.core.config import get_settings
        from app.models.workflows import ActivationMail
        from sqlalchemy.exc import IntegrityError

        address = email.lower()
        if address.endswith("@activation.invalid") or db.scalar(select(User.id).where(User.email == address)):
            raise EnrolmentValidationError("Choose a different student email address.", code="EMAIL_UNAVAILABLE")
        new_user.email = address
        try:
            db.flush()
        except IntegrityError as exc:
            raise EnrolmentValidationError("Choose a different student email address.", code="EMAIL_UNAVAILABLE") from exc
        db.add(ActivationMail(user_id=new_user.id, enrolment_id=enrolment.id))
        mail_status = "queued" if get_settings().mail_ready else "awaiting_setup"

    return EnrolmentOutcome(
        enrolment=enrolment,
        identity=identity,
        duplicate_flags_created=len(flags),
        intake_warning=intake_warning,
        intake_summary=intake_summary,
        activation_email=mail_status,
    )
