import asyncio
import logging
from datetime import datetime, timezone, timedelta
from calendar import monthrange
from app.services.progression import promotion_block
from app.services.grading import managed
from sqlalchemy import select, text
from app.core.database import SessionLocal
from app.models.student import Enrolment
from app.models.workflows import Schedule
from app.services.admissions import notify
from app.services.anomaly_service import scan_and_persist_anomalies
from app.services.audit_service import record_audit_event


def advance(db, course_id=None, today=None):
    today = today or datetime.now(timezone(timedelta(hours=5, minutes=30))).date()
    plans = select(Schedule).where(Schedule.enabled.is_(True), Schedule.first <= today)
    if course_id:
        plans = plans.where(Schedule.course_id == course_id)
    for plan in db.scalars(plans.with_for_update()):
        elapsed = (today.year - plan.first.year)*12 + today.month - plan.first.month
        if today.day < min(plan.first.day, monthrange(today.year,today.month)[1]):
            elapsed -= 1
        target = 2 + elapsed // plan.months
        use_results = managed(db, plan.course_id)
        if target <= plan.applied and not use_results:
            continue
        plan.applied = max(plan.applied, target)
        rows = db.scalars(select(Enrolment).where(Enrolment.course_id == plan.course_id,
                          Enrolment.enrolment_status == "ACTIVE", Enrolment.admission_date <= today,
                          Enrolment.current_semester < min(target,plan.maximum)).with_for_update()).all()
        advanced = 0
        for e in rows:
            if promotion_block(db,e,plan,today):
                continue
            semester = min(plan.maximum, target - (e.progress.delay if e.progress else 0))
            if use_results:
                semester = min(semester, e.current_semester + 1)
            if semester <= e.current_semester:
                continue
            advanced += 1
            old = e.current_semester
            e.current_semester = semester
            record_audit_event(db,actor_user_id=None,actor_role="SYSTEM",entity_type="ENROLMENT",
                entity_id=e.id,action="SEMESTER_ADVANCED",reason="Scheduled course progression",
                previous_value={"current_semester": old},new_value={"current_semester": semester})
            notify(db,"STUDENT_UPDATE",f"{e.course.branch} advanced to semester {semester}.",student=e.student_identity_id,target=f"record:{e.id}")
        if advanced:
            notify(db,"PROGRESSION",f"{rows[0].course.branch} · {advanced} student(s) advanced.",
                   institution=rows[0].institution_id)
            notify(db,"SYNC","")


def run_once():
    with SessionLocal() as db:
        if db.get_bind().dialect.name == "postgresql" and not db.scalar(text("select pg_try_advisory_xact_lock(381992)")):
            return
        advance(db)
        db.flush()
        scan_and_persist_anomalies(db)
        db.commit()


async def worker():
    while True:
        try:
            await asyncio.to_thread(run_once)
        except Exception:
            logging.getLogger(__name__).exception("Academic maintenance failed")
        await asyncio.sleep(60)
