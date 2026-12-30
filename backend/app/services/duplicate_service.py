"""Level 2 & Cross-Institution duplicate and identity conflict detection service."""

from datetime import date
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.models.student import DuplicateFlag, Enrolment, StudentIdentity


def detect_and_flag_duplicates(
    db: Session,
    *,
    identity: StudentIdentity,
    new_enrolment: Enrolment,
    submitted_name: str,
    submitted_dob: date,
) -> list[DuplicateFlag]:
    """Check intra-institution, cross-institution, and demographic consistency conflicts."""
    created_flags: list[DuplicateFlag] = []

    existing_enrolments = db.execute(
        select(Enrolment).where(
            Enrolment.student_identity_id == identity.id,
            Enrolment.id != new_enrolment.id,
        )
    ).scalars().all()

    for existing in existing_enrolments:
        # 1. Cross-institution overlapping ACTIVE enrolment
        if existing.institution_id != new_enrolment.institution_id:
            if existing.enrolment_status == "ACTIVE" and new_enrolment.enrolment_status == "ACTIVE":
                flag = DuplicateFlag(
                    apaar_hash=identity.apaar_hash,
                    masked_apaar=identity.masked_apaar,
                    flag_type="CROSS_INSTITUTION",
                    primary_enrolment_id=existing.id,
                    conflicting_enrolment_id=new_enrolment.id,
                    severity="HIGH",
                    reason=(
                        f"Overlapping ACTIVE enrolment detected for APAAR {identity.masked_apaar} "
                        f"across institutions (IDs {existing.institution_id} and {new_enrolment.institution_id}) "
                        f"for admission years {existing.admission_year}/{new_enrolment.admission_year}. "
                        f"Requires regulatory review; not automatic proof of misconduct."
                    ),
                    investigation_status="OPEN",
                )
                db.add(flag)
                created_flags.append(flag)

        # 2. Intra-institution duplicate active enrolment
        else:
            if existing.enrolment_status == "ACTIVE" and new_enrolment.enrolment_status == "ACTIVE":
                flag = DuplicateFlag(
                    apaar_hash=identity.apaar_hash,
                    masked_apaar=identity.masked_apaar,
                    flag_type="INTRA_INSTITUTION",
                    primary_enrolment_id=existing.id,
                    conflicting_enrolment_id=new_enrolment.id,
                    severity="MEDIUM",
                    reason=(
                        f"Duplicate ACTIVE enrolment detected within institution {new_enrolment.institution_id} "
                        f"for APAAR {identity.masked_apaar} (course IDs {existing.course_id} and {new_enrolment.course_id})."
                    ),
                    investigation_status="OPEN",
                )
                db.add(flag)
                created_flags.append(flag)

        # 3. Level 4 demographic consistency check across submissions
        name_diff = existing.submitted_name.strip().lower() != submitted_name.strip().lower()
        dob_diff = existing.submitted_dob != submitted_dob
        if name_diff or dob_diff:
            mismatches = []
            if name_diff:
                mismatches.append(f"name ('{existing.submitted_name}' vs '{submitted_name}')")
            if dob_diff:
                mismatches.append(f"DOB ({existing.submitted_dob} vs {submitted_dob})")
            flag = DuplicateFlag(
                apaar_hash=identity.apaar_hash,
                masked_apaar=identity.masked_apaar,
                flag_type="IDENTITY_CONFLICT",
                primary_enrolment_id=existing.id,
                conflicting_enrolment_id=new_enrolment.id,
                severity="HIGH",
                reason=(
                    f"Conflicting student demographics for APAAR {identity.masked_apaar}: "
                    + ", ".join(mismatches)
                    + ". Flagged for manual verification."
                ),
                investigation_status="OPEN",
            )
            db.add(flag)
            created_flags.append(flag)

    if created_flags:
        db.flush()
    return created_flags
