"""Shared rules for manual and imported admissions, including changes to existing records."""
from datetime import datetime, timedelta, timezone
from sqlalchemy import ForeignKey, select
from sqlalchemy.orm import Mapped, Session, mapped_column
from app.core.database import Base
from app.models.student import Enrolment, DuplicateFlag, utc_now
from app.models.user import User
from app.models.institution import Course
from app.services.audit_service import record_audit_event
from app.services.intake_service import compute_course_intake_status
from app.services.duplicate_service import detect_and_flag_duplicates


class Notice(Base):
    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    kind: Mapped[str]
    message: Mapped[str]
    seen: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(default=utc_now)


def notify(db: Session, kind, message, *, institution=None, student=None, target=None):
    recipients = select(User.id).where(User.is_active.is_(True))
    if institution:
        recipients = recipients.where(User.role == "INSTITUTION_ADMIN", User.institution_id == institution)
    elif student:
        recipients = recipients.where(User.role == "STUDENT", User.student_identity_id == student)
    else:
        recipients = recipients.where(User.role == "AICTE_ADMIN")
    for uid in db.scalars(recipients):
        row = Notice(user_id=uid, kind=kind, message=message, seen=kind=="SYNC")
        db.add(row)
        if target:
            from app.models.workflows import Destination
            db.flush()
            db.add(Destination(notice_id=row.id, target=target))


def study_year(e, today=None):
    # The original intake cohort never changes. Freeze the display on exit.
    if today is None:
        today = utc_now().astimezone(timezone(timedelta(hours=5, minutes=30))).date()
    if e.enrolment_status != "ACTIVE" and e.updated_at:
        today = min(today, e.updated_at.date())
    progress = getattr(e, "progress", None)
    if progress and (progress.mode != "REGULAR" or progress.delay):
        return (e.current_semester + 1) // 2
    start = e.admission_date
    return max(1, today.year - start.year + 1 - ((today.month, today.day) < (start.month, start.day)))


def check_capacity(db, course):
    db.flush()
    stats = compute_course_intake_status(db, course)
    if stats["potential_excess"]:
        message = (f"{course.institution.name} · {course.course_name} / {course.branch} "
                   f"({course.academic_year}) exceeds intake by {stats['potential_excess']}. "
                   f"{stats['actual_enrolment']} active, {course.approved_intake} regular seats "
                   f"and {course.permitted_supernumerary} additional seats.")
        notify(db, "INTAKE", message, target=f"course:{course.id}")
        notify(db, "INTAKE", message, institution=course.institution_id,target=f"course:{course.id}")
    return stats


def admission_changed(db, e, *, previous=None, flags=None, allowed=False, seat_changed=False):
    """All activation paths use this gate. Only the institution decision can bypass the hold."""
    db.flush()
    activating = e.enrolment_status == "ACTIVE" and previous != "ACTIVE"
    if activating and not allowed:
        if flags is None:
            flags = detect_and_flag_duplicates(db, identity=e.student_identity, new_enrolment=e,
                                               submitted_name=e.submitted_name, submitted_dob=e.submitted_dob)
        if any(f.flag_type in ("CROSS_INSTITUTION", "INTRA_INSTITUTION") for f in flags):
            e.enrolment_status = "PENDING_REVIEW"
            e.validation_status = "WARNING_DUPLICATE"
            notify(db, "MULTIPLE_COURSES",
                   f"{e.institution_student_id} already has an active enrolment. Review the additional "
                   f"{e.course.course_name} / {e.course.branch} admission in Students.",
                   institution=e.institution_id,target=f"admission:{e.id}")
    if previous == "PENDING_REVIEW" and e.enrolment_status != previous:
        for flag in db.scalars(select(DuplicateFlag).where(
                DuplicateFlag.conflicting_enrolment_id == e.id,
                DuplicateFlag.flag_type.in_(("INTRA_INSTITUTION", "CROSS_INSTITUTION")),
                DuplicateFlag.investigation_status == "OPEN")):
            if not allowed:
                flag.investigation_status = "DECLINED"
    text = (f"{e.institution.name} · {e.institution_student_id} · {e.course.course_name} "
            f"{e.course.branch} · {e.enrolment_status.replace('_', ' ').lower()}")
    if allowed:
        notify(db, "MULTIPLE_ALLOWED", "Institution allowed an additional enrolment. " + text, target=f"record:{e.id}")
    elif e.enrolment_status == "REMOVED":
        notify(db, "STUDENT_REMOVED", text,target=f"record:{e.id}")
    else:
        notify(db, "SYNC", "")
    notify(db, "STUDENT_UPDATE", text + f" · Semester {e.current_semester}", student=e.student_identity_id,target=f"record:{e.id}")
    notify(db, "SYNC", "", institution=e.institution_id)
    db.flush()
    if (activating or seat_changed) and e.enrolment_status == "ACTIVE":
        return check_capacity(db, e.course)
    return compute_course_intake_status(db, e.course)

def initialize_existing_alerts(db):
    """Upgrade databases created before the inbox existed, without changing historical seats."""
    if db.scalar(select(Notice.id).limit(1)):
        return
    for course in db.scalars(select(Course)):
        check_capacity(db, course)
    for flag in db.scalars(select(DuplicateFlag).where(
            DuplicateFlag.investigation_status == "OPEN",
            DuplicateFlag.flag_type.in_(("INTRA_INSTITUTION", "CROSS_INSTITUTION")))):
        e = db.get(Enrolment, flag.conflicting_enrolment_id)
        original = db.get(Enrolment, flag.primary_enrolment_id)
        if (e and original and e.enrolment_status == original.enrolment_status == "ACTIVE"
                and e.validation_status in ("VALID", "WARNING_DUPLICATE", "WARNING_INTAKE_EXCESS")):
            e.validation_status = "REVIEW_REQUIRED"
            notify(db, "MULTIPLE_COURSES", f"{e.institution_student_id} has multiple active courses. "
                   "Review the existing admission in Students.", institution=e.institution_id)
            record_audit_event(db, actor_user_id=None, actor_role="SYSTEM", entity_type="ENROLMENT",
                               entity_id=e.id, action="REVIEW_REQUIRED", reason="Existing overlapping admissions")
    notify(db, "SYNC", "")
    db.commit()
