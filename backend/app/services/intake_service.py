"""Course-level approved intake and supernumerary monitoring service."""

from typing import Any
from sqlalchemy import func, select, or_
from sqlalchemy.orm import Session
from app.models.institution import Course, Institution
from app.models.student import Enrolment


def totals(db, *filters):
    extra = or_(Enrolment.is_supernumerary, Enrolment.is_nri, Enrolment.is_oci, Enrolment.is_foreign_national)
    rows = db.execute(select(Enrolment.course_id,func.count(),func.count().filter(extra))
                      .where(Enrolment.enrolment_status == "ACTIVE", *filters)
                      .group_by(Enrolment.course_id))
    return {cid:(n-additional, additional) for cid,n,additional in rows}


def compute_course_intake_status(db: Session, course: Course, counts=None) -> dict[str, Any]:
    if counts is None:
        counts = totals(db, Enrolment.course_id == course.id)
    regular_enrolment, supernumerary_enrolment = counts.get(course.id, (0,0))
    actual_enrolment = regular_enrolment + supernumerary_enrolment
    total_permitted_seats = course.approved_intake + course.permitted_supernumerary
    regular_excess = max(0, regular_enrolment - course.approved_intake)
    total_excess = max(0, actual_enrolment - total_permitted_seats)
    potential_excess = max(regular_excess, total_excess)

    utilization_pct = (
        round((actual_enrolment / total_permitted_seats) * 100, 1)
        if total_permitted_seats > 0
        else 0.0
    )

    if potential_excess > 0:
        compliance_status = "EXCESS_WARNING"
    elif utilization_pct >= 90.0:
        compliance_status = "NEAR_CAPACITY"
    else:
        compliance_status = "WITHIN_INTAKE"

    return {
        "course_id": course.id,
        "institution_id": course.institution_id,
        "course_name": course.course_name,
        "branch": course.branch,
        "degree_level": course.degree_level,
        "academic_year": course.academic_year,
        "approved_intake": course.approved_intake,
        "regular_enrolment": regular_enrolment,
        "permitted_additional_seats": course.permitted_supernumerary,
        "supernumerary_enrolment": supernumerary_enrolment,
        "total_permitted_seats": total_permitted_seats,
        "actual_enrolment": actual_enrolment,
        "potential_excess": potential_excess,
        "utilization_pct": utilization_pct,
        "compliance_status": compliance_status,
    }


def get_institution_intake_summary(db: Session, institution_id: int) -> list[dict[str, Any]]:
    """Return intake monitoring breakdown for every course in an institution."""
    courses = db.execute(
        select(Course)
        .where(Course.institution_id == institution_id)
        .order_by(Course.academic_year.desc(), Course.course_name.asc())
    ).scalars().all()
    counts = totals(db, Enrolment.institution_id == institution_id)
    return [compute_course_intake_status(db, c, counts) for c in courses]


def get_national_intake_compliance(db: Session) -> list[dict[str, Any]]:
    """Return course intake metrics across all institutions for AICTE monitoring."""
    rows = db.execute(
        select(Course, Institution)
        .join(Institution, Course.institution_id == Institution.id)
        .where(Institution.approval_status != "REMOVED")
        .order_by(Institution.name.asc(), Course.course_name.asc())
    ).all()
    counts = totals(db)
    summary = []
    for course, inst in rows:
        item = compute_course_intake_status(db, course, counts)
        item["institution_name"] = inst.name
        item["aicte_code"] = inst.aicte_code
        item["state"] = inst.state
        summary.append(item)
    return summary
