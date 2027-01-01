"""Institution Data Quality Score calculator (Feature 7)."""

from typing import Any
from sqlalchemy import select,func,or_
from sqlalchemy.orm import Session
from app.models.institution import Institution
from app.models.student import DuplicateFlag, Enrolment, StudentIdentity
from app.models.upload import BulkUploadBatch
from app.services.intake_service import get_institution_intake_summary


def compute_institution_quality_score(db: Session, institution_id: int) -> dict[str, Any]:
    """Compute weighted 0-100 data quality indicator for an institution.

    Weights:
    - Local identity consistency: 30
    - Record completeness: 20
    - Duplicate-free records: 20
    - Timely / structured reporting: 15
    - Data consistency & intake compliance: 15
    """
    complete = (StudentIdentity.gender != "") & (Enrolment.institution_student_id != "") & (Enrolment.admission_category != "") & (Enrolment.seat_category != "")
    total,matching,complete_count = db.execute(select(
        func.count(Enrolment.id),
        func.count().filter((Enrolment.submitted_dob == StudentIdentity.dob) & (func.lower(Enrolment.submitted_name) == func.lower(StudentIdentity.full_name))),func.count().filter(complete))
        .select_from(Enrolment).join(StudentIdentity)
        .where(Enrolment.institution_id == institution_id)).one()
    if total == 0:
        return {
            "overall_score": 0,
            "rating": "NO_DATA",
            "disclaimer": "Internal data quality indicator; not an official AICTE accreditation or ranking.",
            "improvements": ["Submit initial student enrolment records via CSV/Excel bulk upload."],
            "parameters": [
                {"name": "Identity consistency", "score": 0, "weight": 30},
                {"name": "Record Completeness", "score": 0, "weight": 20},
                {"name": "Duplicate-Free Records", "score": 0, "weight": 20},
                {"name": "Timely Reporting", "score": 0, "weight": 15},
                {"name": "Data Consistency", "score": 0, "weight": 15},
            ],
        }

    # 1. Consistency of submitted and stored name and birth date (30)
    identity_score = round(matching * 30 / total)

    # 2. Record completeness (20)
    completeness_score = round((complete_count / total) * 20)

    # 3. Duplicate-free records (20)
    ids = select(Enrolment.id).where(Enrolment.institution_id == institution_id)
    inst_dup_count = db.scalar(select(func.count()).select_from(DuplicateFlag).where(
        DuplicateFlag.investigation_status.in_(["OPEN","UNDER_REVIEW"]),
        or_(DuplicateFlag.primary_enrolment_id.in_(ids),DuplicateFlag.conflicting_enrolment_id.in_(ids))))
    dup_free_ratio = max(0.0, (total - inst_dup_count) / total)
    duplicate_score = round(dup_free_ratio * 20)

    # 4. Timely / structured reporting (15)
    batches = db.execute(
        select(BulkUploadBatch).where(BulkUploadBatch.institution_id == institution_id)
    ).scalars().all()
    timely_score = 15 if (len(batches) > 0 or total >= 2) else 10

    # 5. Data consistency & intake compliance (15)
    intake_items = get_institution_intake_summary(db, institution_id)
    excess_courses = sum(1 for item in intake_items if item["potential_excess"] > 0)
    consistency_ratio = max(0.0, (len(intake_items) - excess_courses) / max(1, len(intake_items)))
    consistency_score = round(consistency_ratio * 15)

    overall = identity_score + completeness_score + duplicate_score + timely_score + consistency_score
    if overall >= 90:
        rating = "Excellent"
    elif overall >= 75:
        rating = "Good"
    elif overall >= 60:
        rating = "Fair"
    else:
        rating = "Needs Attention"

    improvements: list[str] = []
    if matching < total:
        improvements.append(f"Review name or birth date differences in {total-matching} record(s).")
    if complete_count < total:
        improvements.append(f"Fill missing demographic/seat metadata on {total - complete_count} record(s).")
    if inst_dup_count > 0:
        improvements.append(f"Resolve {inst_dup_count} open duplicate/consistency flag(s) with AICTE.")
    if excess_courses > 0:
        improvements.append(f"Reconcile intake excess on {excess_courses} course(s).")
    if not improvements:
        improvements.append("All internal data quality benchmarks are healthy.")

    return {
        "overall_score": overall,
        "rating": rating,
        "disclaimer": "Internal data quality indicator; not an official AICTE accreditation or ranking.",
        "improvements": improvements,
        "parameters": [
            {"name": "Identity consistency", "score": identity_score, "weight": 30},
            {"name": "Record Completeness", "score": completeness_score, "weight": 20},
            {"name": "Duplicate-Free Records", "score": duplicate_score, "weight": 20},
            {"name": "Timely Reporting", "score": timely_score, "weight": 15},
            {"name": "Data Consistency", "score": consistency_score, "weight": 15},
        ],
    }


def get_all_institutions_quality_scores(db: Session) -> list[dict[str, Any]]:
    """Return comparative data quality scores across all registered institutions."""
    institutions = db.execute(select(Institution).order_by(Institution.name.asc())).scalars().all()
    results = []
    for inst in institutions:
        score = compute_institution_quality_score(db, inst.id)
        results.append(
            {
                "institution_id": inst.id,
                "aicte_code": inst.aicte_code,
                "institution_name": inst.name,
                "state": inst.state,
                **score,
            }
        )
    return results
