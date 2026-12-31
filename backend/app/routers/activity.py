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
from app.services.admissions import Notice, admission_changed, study_year
from app.services.audit_service import record_audit_event

router = APIRouter(tags=["Admissions"])


@router.get("/notifications")
def inbox(user=Depends(get_current_user), db: Session = Depends(get_db)):
    rows = db.scalars(select(Notice).where(Notice.user_id == user.id, Notice.kind != "SYNC")
                      .order_by(Notice.id.desc()).limit(50))
    return ok_response([dict(id=n.id, kind=n.kind, message=n.message, seen=n.seen,
                             created_at=n.created_at.isoformat()) for n in rows])


@router.post("/notifications/read/{through}")
def mark_read(through: int, user=Depends(get_current_user), db: Session = Depends(get_db)):
    db.execute(update(Notice).where(Notice.user_id == user.id, Notice.id <= through,
                                    Notice.seen.is_(False)).values(seen=True))
    db.commit()
    return ok_response(True)


@router.get("/notifications/stream")
async def stream(request: Request, user=Depends(get_current_user), db: Session = Depends(get_db)):
    uid, engine = user.id, db.get_bind()
    db.close()  # Never reserve a pool connection while waiting for a change.

    def cursor():
        with Session(engine) as session:
            account = session.get(User, uid)
            if not account or not account.is_active or (account.role == "INSTITUTION_ADMIN" and
                    account.institution.approval_status != "APPROVED"):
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
            events.append(dict(action=event.action, date=event.created_at.date().isoformat(),
                               status=values.get("enrolment_status"), semester=values.get("current_semester")))
        result.append(dict(id=e.id, course=e.course.course_name + " · " + e.course.branch,
                           institution=e.institution.name, admitted=e.admission_date.isoformat(),
                           year=study_year(e), semester=e.current_semester, status=e.enrolment_status,
                           events=events))
    return ok_response(result)
