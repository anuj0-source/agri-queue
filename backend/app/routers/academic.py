"""Academic credits and consent-based inter-institution migration."""
from typing import Literal
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import or_, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.core.responses import ok_response
from app.core.vault import seal, reveal
from app.models.institution import Institution, Course
from app.models.student import Enrolment
from app.models.workflows import CreditEntry, CreditTarget, Transfer, Schedule
from app.routers.workflows import audit, registrar
from app.services.admissions import admission_changed, notify
from app.services.credits import ledger
from app.services.grading import review_required
from app.services.enrolment_service import create_enrolment_record, EnrolmentValidationError
from app.services.intake_service import compute_course_intake_status
from app.services.progression import hold, local_date

router = APIRouter(tags=["Credits and transfers"])


class Grade(BaseModel):
    semester: int = Field(ge=1,le=12)
    code: str = Field(min_length=1,max_length=40)
    title: str = Field(min_length=1,max_length=150)
    credits: float = Field(gt=0,le=60,multiple_of=0.5)
    points: float = Field(ge=0,le=10,multiple_of=0.01)
    marks: float | None = Field(None,ge=0,le=100000,multiple_of=0.01)
    max_marks: float | None = Field(None,gt=0,le=100000,multiple_of=0.01)
    id: int | None = None


def editable(db,actor,eid):
    e=db.scalar(select(Enrolment).where(Enrolment.id==eid,Enrolment.institution_id==actor.institution_id,
                                        Enrolment.enrolment_status=="ACTIVE").with_for_update())
    if not e:
        raise HTTPException(404,"Choose an active admission at your institution.")
    return e


@router.put("/credits/{eid}")
def grade(eid:int, data:Grade, user=Depends(registrar),db:Session=Depends(get_db)):
    e=editable(db,user,eid)
    if data.semester>e.current_semester or not data.code.strip() or not data.title.strip():
        raise HTTPException(422,"Enter a subject and a semester already attended.")
    row = db.get(CreditEntry,data.id) if data.id else CreditEntry(enrolment_id=eid)
    if not row or row.enrolment_id!=eid or row.transferred:
        raise HTTPException(409,"This entry cannot be changed.")
    if review_required(db,e.course_id):
        from app.routers.results import evaluate
        if data.id and (row.code != data.code.strip().upper() or row.semester != data.semester):
            raise HTTPException(409,"Keep the same semester and subject code for a correction.")
        values = [e.institution_student_id,e.submitted_name,data.code.strip(),data.title.strip(),
                  str(data.credits),str(data.marks),str(data.max_marks),str(data.points),""]
        if data.marks is None or data.max_marks is None:
            raise HTTPException(422,"Enter marks and maximum marks for the review draft.")
        preview = evaluate(db,user,e.course_id,data.semester,[(2,values)])["data"]
        if preview["errors"] or not preview["count"]:
            raise HTTPException(422,preview["errors"][0] if preview["errors"] else "Grade already recorded.")
        return evaluate(db,user,e.course_id,data.semester,[(2,values)],preview["token"])
    if "marks" in data.model_fields_set or "max_marks" in data.model_fields_set:
        if (data.marks is None) != (data.max_marks is None) or (data.marks or 0) > (data.max_marks or 0):
            raise HTTPException(422, "Enter marks and maximum marks together, within range.")
        row.marks, row.max_marks = data.marks, data.max_marks
    row.code=data.code.strip().upper()
    row.title=data.title.strip()
    row.semester,row.credits,row.points=data.semester,data.credits,data.points
    db.add(row)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,"Subject code already recorded. Edit the existing result.") from None
    audit(db,user,"ENROLMENT",eid,"CREDIT_UPDATED" if data.id else "CREDIT_ADDED",{"entry":row.id,"semester":row.semester,"subject":row.code})
    notify(db,"STUDENT_UPDATE","Your academic credit record was updated.",student=e.student_identity_id)
    db.commit()
    return ok_response(True)


@router.delete("/credits/{eid}/{entry}")
def remove_grade(eid:int,entry:int,user=Depends(registrar),db:Session=Depends(get_db)):
    e=editable(db,user,eid)
    row=db.get(CreditEntry,entry)
    if not row or row.enrolment_id!=eid or row.transferred:
        raise HTTPException(404,"Editable grade not found.")
    if review_required(db,e.course_id):
        raise HTTPException(409,"Submit a corrected result for approval instead of withdrawing published grades.")
    db.delete(row)
    audit(db,user,"ENROLMENT",eid,"CREDIT_REMOVED",{"entry":entry,"semester":row.semester,"subject":row.code})
    notify(db,"STUDENT_UPDATE","A credit entry was withdrawn.",student=e.student_identity_id)
    db.commit()
    return ok_response(True)


class Target(BaseModel):
    required:float=Field(gt=0,le=1000,multiple_of=0.5)


@router.put("/credit-target/{cid}")
def set_target(cid:int,data:Target,user=Depends(registrar),db:Session=Depends(get_db)):
    c=db.get(Course,cid)
    if not c or c.institution_id!=user.institution_id:
        raise HTTPException(404,"Course not found.")
    db.merge(CreditTarget(course_id=cid,required=data.required))
    audit(db,user,"COURSE",cid,"CREDIT_REQUIREMENT",data.model_dump())
    db.commit()
    return ok_response(True)


@router.get("/credit-target")
def targets(user=Depends(registrar),db:Session=Depends(get_db)):
    rows=db.execute(select(CreditTarget.course_id,CreditTarget.required).join(Course)
                    .where(Course.institution_id==user.institution_id))
    return ok_response(dict(rows.all()))


student = require_roles("STUDENT")


def source_record(db,user,eid):
    e=db.scalar(select(Enrolment).where(Enrolment.id==eid,
                Enrolment.student_identity_id==user.student_identity_id).with_for_update())
    if not e:
        raise HTTPException(404,"Admission not found.")
    return e


def options(e):
    return select(Course).join(Institution).where(Institution.approval_status=="APPROVED",
        Course.institution_id!=e.institution_id,Course.academic_year==e.academic_year,
        Course.degree_level==e.course.degree_level,Course.course_name==e.course.course_name)


@router.get("/transfer-options/{eid}")
def destinations(eid:int,user=Depends(student),db:Session=Depends(get_db)):
    e=source_record(db,user,eid)
    return ok_response([dict(id=c.id,name=f"{c.institution.name} · {c.branch} · {c.academic_year}")
                        for c in db.scalars(options(e).order_by(Institution.name))])


class RequestTransfer(BaseModel):
    source:int
    destination:int
    reason:str=Field(min_length=3,max_length=400)
    consent:Literal[True]


def check_source(e):
    if (e.enrolment_status!="ACTIVE" or hold(e) or e.validation_status=="REVIEW_REQUIRED"
            or e.institution.approval_status!="APPROVED" or e.admission_date>local_date()):
        raise HTTPException(409,"Resolve admission reviews and academic holds before transfer.")


def announce(db,t,e,c,user):
    audit(db,user,"ENROLMENT",e.id,"TRANSFER_"+t.state,{"transfer":t.id,"destination":c.id,"current_semester":e.current_semester})
    message=f"Transfer #{t.id} · {t.state.lower().replace('_',' ')}"
    notify(db,"TRANSFER",message,student=e.student_identity_id)
    notify(db,"TRANSFER",message,institution=e.institution_id)
    if t.state in ("RELEASED","ACCEPTED","DECLINED"):
        notify(db,"TRANSFER",message,institution=c.institution_id)
    notify(db,"TRANSFER",message)


@router.post("/transfers")
def request_transfer(data:RequestTransfer,user=Depends(student),db:Session=Depends(get_db)):
    e=source_record(db,user,data.source)
    check_source(e)
    c=db.scalar(options(e).where(Course.id==data.destination))
    if not c or len(data.reason.strip())<3:
        raise HTTPException(422,"Choose a matching course and provide a reason.")
    t=Transfer(source=e.id,pending=e.id,destination=c.id,state="REQUESTED",reason=seal(data.reason.strip()))
    db.add(t)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409,"A transfer request is already open.") from None
    announce(db,t,e,c,user)
    db.commit()
    return ok_response(t.id)


@router.get("/transfers")
def transfers(user=Depends(get_current_user),db:Session=Depends(get_db)):
    q=select(Transfer,Enrolment,Course).select_from(Transfer).join(Enrolment,Transfer.source==Enrolment.id).join(
        Course,Transfer.destination==Course.id)
    if user.role=="STUDENT":
        q=q.where(Enrolment.student_identity_id==user.student_identity_id)
    elif user.role=="INSTITUTION_ADMIN":
        q=q.where(or_(Enrolment.institution_id==user.institution_id,
                      (Course.institution_id==user.institution_id)&(Transfer.state.in_(["RELEASED","ACCEPTED","DECLINED"]))))
    elif user.role!="AICTE_ADMIN":
        raise HTTPException(403,"Access denied.")
    rows=[]
    for t,e,c in db.execute(q.order_by(Transfer.updated.desc())):
        side="source" if user.institution_id==e.institution_id else "destination" if user.institution_id==c.institution_id else user.role
        rows.append(dict(id=t.id,source=t.source,side=side,state=t.state,name=e.submitted_name,reason=reveal(t.reason),
            decision=reveal(t.decision) if t.decision else "",semester=e.current_semester,
            origin=f"{e.institution.name} · {e.course.branch}",destination=f"{c.institution.name} · {c.branch}",
            programme=c.course_name,year=c.academic_year,updated=t.updated.isoformat(),credits=ledger(db,e)))
    return ok_response(rows)


class Decision(BaseModel):
    action:Literal["RELEASED","ACCEPTED","DECLINED","REJECTED","CANCELLED"]
    roll:str=Field("",max_length=64)
    note:str=Field("",max_length=400)


@router.post("/transfers/{tid}")
def decide(tid:int,data:Decision,user=Depends(get_current_user),db:Session=Depends(get_db)):
    t=db.get(Transfer,tid,with_for_update=True)
    if not t or not t.pending:
        raise HTTPException(409,"Request is unavailable or already closed.")
    e=db.get(Enrolment,t.source,with_for_update=True)
    c=db.get(Course,t.destination,with_for_update=True)
    action=data.action
    if action=="CANCELLED":
        permitted=user.role=="STUDENT" and user.student_identity_id==e.student_identity_id
    elif action in ("RELEASED","REJECTED"):
        permitted=user.role=="INSTITUTION_ADMIN" and user.institution_id==e.institution_id and t.state=="REQUESTED"
    else:
        permitted=user.role=="INSTITUTION_ADMIN" and user.institution_id==c.institution_id and t.state=="RELEASED"
    if not permitted:
        raise HTTPException(403,"This decision is not available to your account.")
    if action in ("REJECTED","DECLINED") and not data.note.strip():
        raise HTTPException(422,"Give a reason for declining.")
    if action in ("RELEASED","ACCEPTED"):
        check_source(e)
        if not db.scalar(options(e).where(Course.id==c.id)):
            raise HTTPException(409,"The destination is no longer eligible.")
    previous=t.state
    if not db.execute(update(Transfer).where(Transfer.id==tid,Transfer.state==previous).values(state=action)).rowcount:
        raise HTTPException(409,"Request changed. Refresh the list.")
    if action=="ACCEPTED":
        try:
            receive(db,e,c,t,user,data.roll.strip())
        except HTTPException:
            db.rollback()
            raise
    if action!="RELEASED":
        t.pending=None
    if data.note.strip():
        t.decision=seal(data.note.strip())
    announce(db,t,e,c,user)
    db.commit()
    return ok_response(True)


def receive(db,e,c,t,user,roll):
    if not roll or db.scalar(select(Enrolment.id).where(Enrolment.institution_id==c.institution_id,
                                                        Enrolment.institution_student_id==roll)):
        raise HTTPException(409,"Enter a unique destination student ID.")
    plan=db.get(Schedule,c.id)
    if plan and e.current_semester>plan.maximum:
        raise HTTPException(409,"Semester exceeds the destination course length.")
    seats=compute_course_intake_status(db,c)
    additional = e.is_supernumerary or e.is_nri or e.is_oci or e.is_foreign_national or e.seat_category != "REGULAR"
    full = (seats["supernumerary_enrolment"] >= c.permitted_supernumerary if additional
            else seats["regular_enrolment"] >= c.approved_intake)
    if full or seats["actual_enrolment"] >= seats["total_permitted_seats"]:
        raise HTTPException(409,"No seat is available in the student's category at the destination.")
    if any(r["points"]<4 for r in ledger(db,e)["entries"]):
        raise HTTPException(409,"Resolve failing grades before transferring credits.")
    identity=e.student_identity
    e.enrolment_status="TRANSFERRED"
    db.flush()
    admission_changed(db,e,previous="ACTIVE")
    try:
        new=create_enrolment_record(db,actor=user,institution=c.institution,course=c,
            apaar_id=identity.apaar_id,full_name=e.submitted_name,dob=e.submitted_dob,gender=identity.gender,
            contact_info=None,institution_student_id=roll,academic_year=c.academic_year,
            admission_year=e.admission_year,current_semester=e.current_semester,enrolment_status="ACTIVE",
            admission_date=local_date(),admission_category="TRANSFER",seat_category=e.seat_category,
            is_supernumerary=additional,is_nri=e.is_nri,is_oci=e.is_oci,is_foreign_national=e.is_foreign_national).enrolment
    except EnrolmentValidationError as exc:
        raise HTTPException(409,str(exc)) from exc
    if new.enrolment_status!="ACTIVE" or new.validation_status=="WARNING_DUPLICATE":
        raise HTTPException(409,"Resolve other active admissions before accepting this transfer.")
    t.admitted=new.id
    for row in db.scalars(select(CreditEntry).where(CreditEntry.enrolment_id==e.id)):
        db.add(CreditEntry(enrolment_id=new.id,semester=row.semester,title=row.title,
              code=row.code,credits=row.credits,points=row.points,marks=row.marks,max_marks=row.max_marks,transferred=True))
    audit(db,user,"ENROLMENT",new.id,"TRANSFER_IN",{"transfer":t.id,"current_semester":new.current_semester})
