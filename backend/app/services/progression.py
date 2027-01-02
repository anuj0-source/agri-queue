"""Shared calendar and eligibility rules for admissions and registrar review."""
from app.services.grading import result_block
from calendar import monthrange
from datetime import date, datetime, timedelta, timezone
from sqlalchemy import select
from app.models.workflows import Schedule, SubjectBacklog


def local_date():
    return datetime.now(timezone(timedelta(hours=5, minutes=30))).date()


def boundary(plan, semester):
    # Semester 2 is the anchor. Clamp month ends without drifting later dates.
    months = plan.first.month - 1 + (semester-2)*plan.months
    year = plan.first.year + months//12
    month = months%12+1
    return date(year,month,min(plan.first.day,monthrange(year,month)[1]))


def hold(e):
    return bool(e.progress and (e.progress.mode != "REGULAR" or e.progress.backlogs))


def promotion_block(db, e, plan, today):
    if e.enrolment_status != "ACTIVE" or e.admission_date > today:
        return "Inactive or not yet admitted"
    if e.validation_status == "REVIEW_REQUIRED":
        return "Admission review required"
    if hold(e):
        return "Academic hold"
    if e.current_semester >= plan.maximum:
        return "Final semester"
    return result_block(db, e, e.current_semester)


def graduation_block(db,e):
    plan = db.get(Schedule,e.course_id)
    if not plan:
        return "Set the final semester in Courses & intake first."
    if e.validation_status == "REVIEW_REQUIRED":
        return "Resolve the admission review first."
    if hold(e) or db.scalar(select(SubjectBacklog.id).where(
            SubjectBacklog.enrolment_id==e.id,SubjectBacklog.cleared.is_(None))):
        return "Clear all subjects and resume progression first."
    from app.services.credits import ledger
    grades = ledger(db,e)
    block = result_block(db, e, e.current_semester)
    if block:
        return block
    if grades["required"] and grades["earned"] < grades["required"]:
        return f"Earned {grades['earned']:g} of {grades['required']:g} required credits."
    if e.current_semester != plan.maximum:
        return f"Graduation requires semester {plan.maximum}."
    return None


def earliest_completion(plan):
    return boundary(plan,plan.maximum+1) - timedelta(days=1)
