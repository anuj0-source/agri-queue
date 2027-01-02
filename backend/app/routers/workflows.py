"""Two-way reviews, academic schedules and consent-scoped records."""
from datetime import date
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, File, Form, UploadFile, Response
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.core.responses import ok_response
from app.core.vault import seal, reveal, vault
from app.models.user import User
from app.models.student import Enrolment, DuplicateFlag
from app.models.institution import Institution, Course
from app.services.progression import graduation_block, earliest_completion, local_date, promotion_block
from app.models.workflows import SubjectBacklog, Case, Reply, Achievement, Sharing, Schedule, Progress
from app.services.admissions import notify
from app.services.audit_service import record_audit_event

router = APIRouter(tags=["Academic operations"])
staff = require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")
registrar = require_roles("INSTITUTION_ADMIN")


def audit(db, user, kind, key, action, fields=None):
    record_audit_event(db, actor_user_id=user.id, actor_role=user.role, entity_type=kind,
                       entity_id=key, action=action, reason=action.replace("_", " "), new_value=fields)


def post(db, case, user, state, body):
    case.state = state
    db.flush()
    db.add(Reply(case_id=case.id, actor=user.id, state=state, body=seal(body)))
    audit(db, user, "CASE", case.id, state)
    admin = user.role == "AICTE_ADMIN"
    notify(db, "CLARIFICATION" if state == "REQUESTED" else "CASE",
           f"Case #{case.id} · {case.title} · {state.lower()} · {body}",
           institution=case.institution_id if admin else None)
    notify(db, "SYNC", "", institution=None if admin else case.institution_id)


def request_case(db, user, source, reference, institution, title, body):
    db.flush()
    case = db.scalar(select(Case).where(Case.source == source, Case.reference == reference,
                                        Case.institution_id == institution).with_for_update())
    if not case:
        case = Case(source=source, reference=reference, institution_id=institution, title=title)
        db.add(case)
    post(db, case, user, "REQUESTED", body)


@router.get("/cases")
def cases(user: User = Depends(staff), db: Session = Depends(get_db)):
    query = select(Case, Institution.name).join(Institution)
    if user.role == "INSTITUTION_ADMIN":
        query = query.where(Case.institution_id == user.institution_id)
    rows = db.execute(query.order_by(Case.updated.desc())).all()
    inbox = {}
    for case, name in rows:
        inbox[case.id] = dict(id=case.id, institution=name, title=case.title, state=case.state, messages=[])
    if inbox:
        for m, role in db.execute(select(Reply, User.role).join(User).where(
                Reply.case_id.in_(inbox.keys())).order_by(Reply.id)):
            inbox[m.case_id]["messages"].append(dict(sender="AICTE" if role=="AICTE_ADMIN" else "Institution",
                                                    body=reveal(m.body), date=m.created, state=m.state))
    return ok_response(list(inbox.values()))


class Message(BaseModel):
    state: Literal["RESPONDED", "REQUESTED", "CLOSED"]
    body: str = Field(max_length=1000)
    revision: int


@router.post("/cases/{cid}")
def reply(cid: int, data: Message, user: User = Depends(staff), db: Session = Depends(get_db)):
    case = db.scalar(select(Case).where(Case.id == cid).with_for_update())
    admin = user.role == "AICTE_ADMIN"
    if not case or (not admin and case.institution_id != user.institution_id):
        raise HTTPException(404, "Case not found.")
    if (data.state == "RESPONDED") == admin:
        raise HTTPException(403, "Action unavailable.")
    if case.state == "CLOSED" or (not admin and case.state != "REQUESTED"):
        raise HTTPException(409, "This case is no longer awaiting this action.")
    if len(data.body.strip()) < 3:
        raise HTTPException(422, "Include a message.")
    from sqlalchemy import func
    if db.scalar(select(func.count()).select_from(Reply).where(Reply.case_id == cid)) != data.revision:
        raise HTTPException(409, "Case changed. Refresh before responding.")
    if data.state == "CLOSED" and case.source == "FLAG":
        flag = db.get(DuplicateFlag, case.reference)
        if flag and flag.investigation_status=="CONFIRMED_DUPLICATE" and flag.flag_type!="IDENTITY_CONFLICT":
            pair = db.scalars(select(Enrolment).where(Enrolment.id.in_(
                [flag.primary_enrolment_id, flag.conflicting_enrolment_id]))).all()
            if len(pair)==2 and all(e.enrolment_status in ("ACTIVE","PENDING_REVIEW") for e in pair):
                raise HTTPException(409, "The overlap remains. Request correction or mark the enrolments valid after investigation.")
    post(db, case, user, data.state, data.body.strip())
    db.flush()
    if data.state=="CLOSED" and case.source=="FLAG" and flag and flag.investigation_status=="CONFIRMED_DUPLICATE":
        if not db.scalar(select(Case.id).where(Case.source=="FLAG", Case.reference==flag.id, Case.state!="CLOSED")):
            flag.investigation_status="RESOLVED_CORRECTED"
            audit(db,user,"DUPLICATE_FLAG",flag.id,"RESOLVED_CORRECTED")
            for iid in db.scalars(select(Case.institution_id).where(Case.source=="FLAG", Case.reference==flag.id)):
                notify(db,"FLAG_DECISION",f"Flag #{flag.id} · Correction accepted by AICTE.",institution=iid,target=f"flag:{flag.id}")
    db.commit()
    return ok_response(True)


@router.get("/schedules")
def schedules(user: User = Depends(registrar), db: Session = Depends(get_db)):
    return ok_response([dict(course_id=s.course_id, first=s.first, months=s.months, maximum=s.maximum,
                             enabled=s.enabled) for s in db.scalars(select(Schedule).join(Course).where(
                                 Course.institution_id == user.institution_id))])


class Calendar(BaseModel):
    first: date
    months: int = Field(ge=1, le=12)
    maximum: int = Field(ge=2, le=12)
    enabled: bool


@router.put("/schedules/{course_id}")
def schedule(course_id: int, data: Calendar, user: User = Depends(registrar), db: Session = Depends(get_db)):
    course = db.get(Course, course_id)
    if not course or course.institution_id != user.institution_id:
        raise HTTPException(404, "Course not found.")
    db.merge(Schedule(course_id=course_id, **data.model_dump(), applied=0))
    audit(db, user, "COURSE", course_id, "SEMESTER_PLAN", data.model_dump())
    db.flush()
    from app.services.maintenance import advance
    advance(db, course_id)
    db.commit()
    return ok_response(True)


def consent(db, sid, iid):
    return db.scalar(select(Sharing.granted).where(Sharing.student_id == sid,
                      Sharing.institution_id == iid).order_by(Sharing.id.desc()).limit(1))


def attended(db, sid, iid):
    return db.scalar(select(Enrolment.id).where(Enrolment.student_identity_id == sid,
                     Enrolment.institution_id == iid, Enrolment.enrolment_status.in_(["ACTIVE","COMPLETED"])))


@router.get("/consents")
def consents(user: User = Depends(require_roles("STUDENT")), db: Session = Depends(get_db)):
    return ok_response([dict(institution_id=s.institution_id, name=name, granted=s.granted, created=s.created)
                        for s, name in db.execute(select(Sharing, Institution.name).join(Institution).where(
                            Sharing.student_id == user.student_identity_id).order_by(Sharing.id.desc()))])


@router.post("/consents/{iid}")
def share(iid: int, granted: bool, user: User = Depends(require_roles("STUDENT")), db: Session = Depends(get_db)):
    sid = user.student_identity_id
    if granted and not attended(db, sid, iid):
        raise HTTPException(403, "No eligible admission.")
    db.add(Sharing(institution_id=iid, student_id=sid, granted=granted))
    audit(db, user, "STUDENT", sid, "SHARING_GRANTED" if granted else "SHARING_REVOKED", {"institution":iid})
    notify(db, "SYNC", "", institution=iid)
    db.commit()
    return ok_response(True)


def readable(db, user, sid):
    query = select(Achievement, Enrolment).join(Enrolment).where(
        Enrolment.student_identity_id == sid, Achievement.withdrawn.is_(False))
    if user.role == "STUDENT" and user.student_identity_id != sid:
        raise HTTPException(403, "Not your academic record.")
    if user.role == "INSTITUTION_ADMIN":
        iid = user.institution_id
        if not (attended(db, sid, iid) and consent(db, sid, iid)):
            query = query.where(Enrolment.institution_id == iid)
    return query


@router.get("/achievements/{sid}")
def achievements(sid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ok_response([dict(id=a.id, enrolment_id=e.id, institution=e.institution.name,
        course=e.course.branch, semester=a.semester, awarded=a.awarded, title=reveal(a.title),
        kind=a.kind, attached=a.attached, editable=user.institution_id == e.institution_id)
        for a,e in db.execute(readable(db,user,sid).order_by(Achievement.awarded.desc()))])


@router.post("/achievements/{eid}")
def add(eid: int, kind: Literal["Result","Qualification","Graduation"] = Form(...),
        title: str = Form(..., min_length=2, max_length=300), semester: int = Form(..., ge=1, le=12),
        awarded: date = Form(...), document: UploadFile | None = File(None),
        user: User = Depends(registrar), db: Session = Depends(get_db)):
    e = db.get(Enrolment, eid)
    if not e or e.institution_id != user.institution_id or e.enrolment_status not in ("ACTIVE", "COMPLETED"):
        raise HTTPException(403, "Select an active or completed enrolment.")
    if kind == "Graduation" and not (e.progress and e.progress.serial):
        raise HTTPException(409,"Graduate the student before attaching graduation documents.")
    if awarded < e.admission_date or awarded > date.today() or not title.strip():
        raise HTTPException(422, "Check the award date and description.")
    blob = None
    if document and document.filename:
        blob = document.file.read(3_000_001)
        if len(blob)>3_000_000 or not blob.startswith(b"%PDF-") or b"%%EOF" not in blob[-1024:]:
            raise HTTPException(422, "Choose a PDF up to 3 MB.")
    a = Achievement(enrolment_id=e.id, kind=kind, semester=semester, title=seal(title.strip()),
                    awarded=awarded, attached=bool(blob), document=vault().encrypt(blob) if blob else None)
    db.add(a)
    db.flush()
    audit(db,user,"ENROLMENT",eid,"ACHIEVEMENT_ADDED",{"achievement":a.id,"semester":semester})
    notify(db,"STUDENT_UPDATE",kind + " added for " + e.course.branch,student=e.student_identity_id,target=f"record:{e.id}")
    db.commit()
    return ok_response(a.id)


@router.delete("/achievements/{aid}")
def withdraw(aid: int, user: User = Depends(registrar), db: Session = Depends(get_db)):
    a = db.get(Achievement, aid)
    e = db.get(Enrolment,a.enrolment_id) if a else None
    if not e or e.institution_id != user.institution_id:
        raise HTTPException(404,"Record not found.")
    a.withdrawn = True
    audit(db,user,"ENROLMENT",e.id,"ACHIEVEMENT_WITHDRAWN",{"achievement":aid})
    notify(db,"STUDENT_UPDATE","Academic entry withdrawn for " + e.course.branch,student=e.student_identity_id,target=f"record:{e.id}")
    db.commit()
    return ok_response(True)


@router.get("/achievements/{sid}/{aid}/file")
def file(sid: int, aid: int, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    item = db.scalar(readable(db,user,sid).where(Achievement.id == aid))
    if not item or not item.document:
        raise HTTPException(404, "Document unavailable.")
    audit(db,user,"ACHIEVEMENT",aid,"DOCUMENT_DOWNLOADED")
    content = vault().decrypt(item.document)
    db.commit()
    return Response(content,media_type="application/pdf",headers={"Cache-Control":"no-store",
                    "Content-Disposition":f'attachment; filename="record-{aid}.pdf"', "X-Content-Type-Options":"nosniff"})


class ProgressAction(BaseModel):
    action: Literal["REPEAT", "BACKLOG", "RESUME", "GRADUATE", "REVOKE", "ALUMNI"]
    semester: int = Field(1, ge=1, le=12)
    subjects: list[str] = Field(default_factory=list, max_length=100)
    marks: int | None = Field(None,ge=0,le=100)
    credits_confirmed: bool = False
    note: str = Field("",max_length=200)
    award: str = Field("",max_length=150)
    graduated: date | None = None
    alumni: Literal["Employed","Further study","Seeking work","Self-employed","Other"] | None = None


@router.post("/progress/{eid}")
def progress(eid: int, data: ProgressAction, user: User = Depends(registrar), db: Session = Depends(get_db)):
    from datetime import datetime, timezone, timedelta
    import json
    import secrets
    from app.services.admissions import admission_changed
    today = datetime.now(timezone(timedelta(hours=5,minutes=30))).date()
    e = db.scalar(select(Enrolment).where(Enrolment.id == eid,
                  Enrolment.institution_id == user.institution_id).with_for_update())
    if not e or e.enrolment_status not in ("ACTIVE","COMPLETED"):
        raise HTTPException(403,"Choose an active or completed enrolment at your institution.")
    p = e.progress
    if not p:
        p = Progress(enrolment_id=eid,mode="REGULAR",backlogs=0,delay=0)
        db.add(p)
        e.progress = p
    action = data.action
    old_serial = p.serial
    if action in ("REPEAT","BACKLOG","RESUME"):
        if e.enrolment_status != "ACTIVE" or not data.note.strip():
            raise HTTPException(422,"An active enrolment and reason are required.")
        if data.semester > e.current_semester or (action != "REPEAT" and data.semester != e.current_semester):
            raise HTTPException(422,"Use the current semester or select an earlier one for a repeat.")
        if action == "BACKLOG":
            names = [v.strip() for v in data.subjects if v.strip()]
            if not names or any(len(v)>100 for v in names):
                raise HTTPException(422,"Enter subject names up to 100 characters each.")
            existing = db.scalars(select(SubjectBacklog).where(SubjectBacklog.enrolment_id==eid,
                                   SubjectBacklog.cleared.is_(None))).all()
            if p.backlogs > len(existing):
                raise HTTPException(409,"Resolve the previous count-only hold before adding named subjects.")
            unique = {reveal(row.subject).casefold() for row in existing}
            for name in names:
                if name.casefold() in unique:
                    raise HTTPException(409,"This subject is already outstanding.")
                unique.add(name.casefold())
                db.add(SubjectBacklog(enrolment_id=eid,semester=e.current_semester,subject=seal(name),
                                      marks=data.marks,recorded=today))
            p.backlogs = len(unique)
        if action == "RESUME":
            if p.mode == "REGULAR":
                raise HTTPException(409,"No hold to release.")
            if db.scalar(select(SubjectBacklog.id).where(SubjectBacklog.enrolment_id==eid,
                         SubjectBacklog.cleared.is_(None))):
                raise HTTPException(409,"Clear the outstanding subjects first.")
            plan = db.get(Schedule,e.course_id)
            p.delay = max(0,plan.applied-data.semester) if plan and plan.enabled else 0
            p.backlogs = 0
        p.mode = "REGULAR" if action == "RESUME" else action
        p.note = seal(data.note.strip())
        e.current_semester = data.semester
    elif action == "GRADUATE":
        block = graduation_block(db,e)
        if block or p.serial:
            raise HTTPException(409,block or "A certificate has already been issued.")
        if not data.credits_confirmed:
            raise HTTPException(422,"Confirm completion of all required subjects and credits.")
        earliest = earliest_completion(db.get(Schedule,e.course_id))
        if not data.graduated or data.graduated < earliest:
            raise HTTPException(422,f"The earliest completion date is {earliest}.")
        if not data.graduated or not e.admission_date <= data.graduated <= today or not data.award.strip():
            raise HTTPException(422,"Enter an award and a completion date between admission and today.")
        if e.enrolment_status == "ACTIVE":
            e.enrolment_status = "COMPLETED"
            admission_changed(db,e,previous="ACTIVE")
        p.graduated = data.graduated
        p.award = data.award.strip()
        p.serial = "VS-" + secrets.token_hex(8).upper()
        p.snapshot = seal(json.dumps(dict(name=e.submitted_name, roll=e.institution_student_id,
            apaar=e.student_identity.apaar_id, institution=e.institution.name, code=e.institution.aicte_code,
            course=e.course.course_name+" / "+e.course.branch, award=p.award,
            graduated=str(p.graduated), issued=str(today))))
        p.alumni = None
    elif action == "REVOKE":
        if not p.serial or not data.note.strip():
            raise HTTPException(422,"Select an issued certificate and give a reason.")
        p.serial = p.snapshot = p.award = p.graduated = p.alumni = None
        p.note = seal(data.note.strip())
    else:
        if not p.serial or not data.alumni:
            raise HTTPException(422,"Select a graduate and alumni status.")
        p.alumni = data.alumni
    audit(db,user,"ENROLMENT",eid,"ACADEMIC_"+action,dict(enrolment_status=e.enrolment_status,
          current_semester=e.current_semester,backlogs=p.backlogs,credits_confirmed=data.credits_confirmed,serial=p.serial or old_serial,alumni=p.alumni))
    notify(db,"STUDENT_UPDATE",f"{e.course.branch} · {action.lower()} recorded.", student=e.student_identity_id)
    notify(db,"SYNC","",institution=e.institution_id)
    notify(db,"SYNC","")
    db.commit()
    return ok_response(True)


@router.get("/certificates/{serial}")
def certificate(serial: str, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    import json
    from app.services.certificate import render
    e = db.scalar(select(Enrolment).join(Progress).where(Progress.serial == serial,
                  Enrolment.enrolment_status == "COMPLETED"))
    if not e or not ((user.role == "STUDENT" and user.student_identity_id == e.student_identity_id)
                     or (user.role == "INSTITUTION_ADMIN" and user.institution_id == e.institution_id)):
        raise HTTPException(404,"Certificate unavailable.")
    pdf = render(json.loads(reveal(e.progress.snapshot)),serial)
    audit(db,user,"CERTIFICATE",serial,"CERTIFICATE_DOWNLOADED")
    db.commit()
    return Response(pdf,media_type="application/pdf",headers={"Content-Disposition":f'attachment; filename="{serial}.pdf"'})


class Clearance(BaseModel):
    result: int | None = Field(None,ge=0,le=100)


@router.post("/backlogs/{subject_id}/clear")
def clear_subject(subject_id:int, data:Clearance, user:User=Depends(registrar), db:Session=Depends(get_db)):
    e = db.scalar(select(Enrolment).join(SubjectBacklog).where(SubjectBacklog.id==subject_id,
                  Enrolment.institution_id==user.institution_id).with_for_update())
    if not e or e.enrolment_status!="ACTIVE":
        raise HTTPException(404,"Active enrolment not found.")
    row = db.get(SubjectBacklog,subject_id)
    if row.cleared:
        raise HTTPException(409,"Already cleared.")
    row.cleared = local_date()
    row.result = data.result
    e.progress.backlogs -= 1
    audit(db,user,"ENROLMENT",e.id,"SUBJECT_CLEARED",dict(subject_id=row.id,backlogs=e.progress.backlogs))
    notify(db,"STUDENT_UPDATE","A subject backlog was cleared.",student=e.student_identity_id)
    notify(db,"SYNC","",institution=user.institution_id)
    db.commit()
    return ok_response(True)


class Promotion(BaseModel):
    semester: int = Field(ge=1,le=11)
    ids: list[int] = Field(min_length=1,max_length=1000)


def review_plan(db,user,cid,lock=False):
    query = select(Schedule).join(Course).where(Course.id==cid,Course.institution_id==user.institution_id)
    plan = db.scalar(query.with_for_update() if lock else query)
    if not plan:
        raise HTTPException(404,"Save the course schedule first.")
    if plan.enabled:
        raise HTTPException(409,"Turn off automatic promotion before reviewing a batch.")
    return plan


@router.get("/promotions/{cid}")
def candidates(cid:int, user:User=Depends(registrar), db:Session=Depends(get_db)):
    plan = review_plan(db,user,cid)
    rows = db.scalars(select(Enrolment).where(Enrolment.course_id==cid,Enrolment.institution_id==user.institution_id,
                       Enrolment.enrolment_status=="ACTIVE").order_by(Enrolment.submitted_name))
    today = local_date()
    return ok_response([dict(id=e.id,name=e.submitted_name,roll=e.institution_student_id,
                       semester=e.current_semester,block=promotion_block(db,e,plan,today)) for e in rows])


@router.post("/promotions/{cid}")
def promote(cid:int, data:Promotion, user:User=Depends(registrar),db:Session=Depends(get_db)):
    plan = review_plan(db,user,cid,True)
    rows = db.scalars(select(Enrolment).where(Enrolment.course_id==cid,Enrolment.institution_id==user.institution_id,
                      Enrolment.id.in_(data.ids)).order_by(Enrolment.id).with_for_update()).all()
    today = local_date()
    if len(rows)!=len(data.ids) or any(e.current_semester!=data.semester or promotion_block(db,e,plan,today) for e in rows):
        raise HTTPException(409,"The selected records are no longer eligible. Refresh the review.")
    for e in rows:
        e.current_semester += 1
        audit(db,user,"ENROLMENT",e.id,"BATCH_PROMOTION",dict(previous_semester=data.semester,
              current_semester=e.current_semester))
        notify(db,"STUDENT_UPDATE",f"{e.course.branch} advanced to semester {e.current_semester}.",
               student=e.student_identity_id)
    notify(db,"PROGRESSION",f"{len(rows)} student(s) promoted to semester {data.semester+1}.",institution=user.institution_id)
    notify(db,"SYNC","")
    db.commit()
    return ok_response(len(rows))
