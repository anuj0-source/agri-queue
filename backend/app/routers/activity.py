"""Live notifications and student timelines, restricted to the signed-in user's scope."""
import asyncio
import json
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy import or_, func, select, update
from sqlalchemy.orm import Session
from starlette.concurrency import run_in_threadpool
from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.core.responses import ok_response
from app.models.audit import AuditEvent
from app.models.student import Enrolment
from app.models.user import User
from app.models.workflows import Destination, Schedule, SubjectBacklog
from app.core.vault import reveal
from app.services.credits import ledger
from app.services.grading import review_required
from app.services.progression import graduation_block, earliest_completion, local_date
from app.services.admissions import Notice, admission_changed, study_year
from app.services.audit_service import record_audit_event

router = APIRouter(tags=["Admissions"])


@router.get("/notifications")
def inbox(before: int | None = None, user=Depends(get_current_user), db: Session = Depends(get_db)):
    visible = (Notice.user_id == user.id, Notice.kind.not_in(("SYNC", "CLEARED")))
    query = select(Notice, Destination.target).outerjoin(Destination).where(*visible)
    if before is not None:
        query = query.where(Notice.id < before)
    rows = db.execute(query.order_by(Notice.id.desc()).limit(51)).all()
    unread = db.scalar(select(func.count()).select_from(Notice).where(*visible, Notice.seen.is_(False)))
    return ok_response([dict(id=n.id, target=target, kind=n.kind, message=n.message, seen=n.seen,
                             created_at=n.created_at.isoformat()) for n, target in rows[:50]],
                       {"unread": unread, "has_more": len(rows) > 50})


@router.post("/notifications/clear/{through}")
def clear_inbox(through: int, user=Depends(get_current_user), db: Session = Depends(get_db)):
    # Keep notification IDs stable for stream cursors and linked destinations.
    result = db.execute(update(Notice).where(
        Notice.user_id == user.id, Notice.id <= through, Notice.kind.not_in(("SYNC", "CLEARED"))
    ).values(kind="CLEARED", message="", seen=True))
    if result.rowcount:
        db.add(Notice(user_id=user.id, kind="SYNC", message="", seen=True))
    db.commit()
    return inbox(user=user, db=db)


@router.post("/notifications/read/{through}")
def mark_read(through: int, user=Depends(get_current_user), db: Session = Depends(get_db)):
    db.execute(update(Notice).where(Notice.user_id == user.id, Notice.id <= through,
                                    Notice.seen.is_(False)).values(seen=True))
    db.commit()
    return ok_response(True)


@router.get("/notifications/stream")
async def stream(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    from app.core.deps import session_user
    claims = request.state.jwt_claims
    uid, engine = user.id, db.get_bind()
    db.close()

    def cursor():
        with Session(engine) as session:
            account = session_user(session,claims)
            if not account or (account.role == "INSTITUTION_ADMIN" and
                    (not account.institution or account.institution.approval_status != "APPROVED")):
                return None
            return session.scalar(select(func.max(Notice.id)).where(Notice.user_id == uid)) or 0

    async def events():
        last = -1
        for tick in range(300):  # Reconnect periodically for a fresh bearer-token check.
            if await request.is_disconnected():
                return
            current = await run_in_threadpool(cursor)
            if current is None:
                yield "data: signed-out\n\n"
                return
            if current != last:
                last = current
                yield f"data: {current}\n\n"
            elif tick % 15 == 0:
                yield ": heartbeat\n\n"
            await asyncio.sleep(1)

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})


class Decision(BaseModel):
    allow: bool


@router.post("/enrolments/{eid}/decision")
def decide(eid: int, body: Decision, actor=Depends(require_roles("INSTITUTION_ADMIN")),
           db: Session = Depends(get_db)):
    status = "ACTIVE" if body.allow else "WITHDRAWN"
    changed = db.execute(update(Enrolment).where(
        Enrolment.id == eid, Enrolment.institution_id == actor.institution_id,
        or_(Enrolment.enrolment_status == "PENDING_REVIEW",
            (Enrolment.enrolment_status == "ACTIVE") & (Enrolment.validation_status == "REVIEW_REQUIRED"))
    ).values(enrolment_status=status, validation_status="MULTIPLE_ALLOWED" if body.allow else "DECLINED"))
    if not changed.rowcount:
        raise HTTPException(409, "No pending admission for this institution.")
    e = db.get(Enrolment, eid)
    admission_changed(db, e, previous="PENDING_REVIEW", allowed=body.allow)
    record_audit_event(db, actor_user_id=actor.id, actor_role=actor.role, entity_type="ENROLMENT",
                       entity_id=e.id, action="MULTIPLE_ALLOWED" if body.allow else "MULTIPLE_DECLINED",
                       reason="Additional course decision", new_value={"enrolment_status": status})
    db.commit()
    return ok_response({"status": status})


@router.get("/students/{identity_id}/timeline")
def timeline(identity_id: int, actor=Depends(get_current_user), db: Session = Depends(get_db)):
    stmt = select(Enrolment).where(Enrolment.student_identity_id == identity_id)
    if actor.role == "INSTITUTION_ADMIN":
        stmt = stmt.where(Enrolment.institution_id == actor.institution_id)
    if actor.role == "STUDENT" and actor.student_identity_id != identity_id:
        raise HTTPException(403, "This is not your record.")
    rows = db.scalars(stmt.order_by(Enrolment.admission_date.desc())).all()
    if not rows:
        raise HTTPException(404, "No accessible enrolments.")
    result = []
    for e in rows:
        history = db.scalars(select(AuditEvent).where(AuditEvent.entity_type == "ENROLMENT",
            AuditEvent.entity_id == str(e.id)).order_by(AuditEvent.sequence_no.desc()))
        events = []
        for event in history:
            values = json.loads(event.new_value_json or "{}")
            semester = values.get("semester") or values.get("current_semester")
            events.append(dict(action=event.action, date=event.created_at.date().isoformat(),
                               status=values.get("alumni") or values.get("enrolment_status"),
                               subject=values.get("subject") if event.action in (
                                   "CREDIT_ADDED","CREDIT_UPDATED","CREDIT_REMOVED","BACKLOG_OPENED","BACKLOG_CLEARED"
                               ) else None,
                               semester=semester if isinstance(semester,int) and 1<=semester<=12 else None))
        p = e.progress
        progress = None
        if p:
            progress = dict(mode=p.mode,backlogs=p.backlogs,note=reveal(p.note) if p.note else "",
                            serial=p.serial,graduated=p.graduated.isoformat() if p.graduated else None,
                            alumni=p.alumni,award=p.award,download=actor.role != "AICTE_ADMIN")
        subjects = [dict(id=b.id,subject=reveal(b.subject),semester=b.semester,marks=b.marks,
                         recorded=b.recorded.isoformat(),cleared=b.cleared.isoformat() if b.cleared else None,
                         result=b.result) for b in db.scalars(select(SubjectBacklog).where(
                             SubjectBacklog.enrolment_id==e.id).order_by(SubjectBacklog.id))]
        plan = db.get(Schedule,e.course_id)
        grades = ledger(db,e)
        earliest = max(earliest_completion(plan), e.admission_date) if plan else None
        block = graduation_block(db,e)
        if not block and earliest and earliest > local_date():
            block = f"Teaching period ends on {earliest}."
        result.append(dict(id=e.id, progress=progress, subjects=subjects,credits=grades,
                           review=review_required(db,e.course_id) if actor.role=="INSTITUTION_ADMIN" else False,
                           grade_backlogs=[r for r in grades["entries"] if r["points"]<4],
                           graduation_block=block, graduation_eligible=not block and e.enrolment_status=="ACTIVE",
                           earliest=earliest.isoformat() if earliest else None, course=e.course.course_name + " · " + e.course.branch,
                           institution=e.institution.name, admitted=e.admission_date.isoformat(),
                           year=study_year(e), semester=e.current_semester, status=e.enrolment_status,
                           cohort=e.academic_year, admission_category=e.admission_category,
                           final_semester=plan.maximum if plan else None,
                           events=events))
    return ok_response(result)
