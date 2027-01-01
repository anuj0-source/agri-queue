"""Anomaly and institution quality reporting."""

from typing import Literal
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import require_roles
from app.core.responses import ok_response
from app.models.intelligence import AnomalyRecord
from app.models.user import User
from app.services.anomaly_service import list_anomalies, scan_and_persist_anomalies
from app.services.audit_service import record_audit_event
from app.routers.workflows import request_case
from app.services.quality_service import get_all_institutions_quality_scores

router = APIRouter(prefix="/intelligence", tags=["Phase 3 Intelligence"])


class AnomalyUpdateRequest(BaseModel):
    request_clarification: bool = False
    investigation_status: Literal["UNDER_REVIEW", "DISMISSED_EXPLAINED", "ESCALATED"]
    reviewer_notes: str = Field(min_length=3, max_length=1000)


@router.post("/anomalies/scan")
def run_anomaly_scan(
    current_user: User = Depends(require_roles("AICTE_ADMIN")),
    db: Session = Depends(get_db),
):
    findings = scan_and_persist_anomalies(db)
    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="ANOMALY_SCAN",
        entity_id="NATIONAL",
        action="ANOMALY_SCAN_COMPLETED",
        reason=f"AICTE executed rule-based anomaly scan ({len(findings)} active finding(s)).",
    )
    db.commit()
    return ok_response(findings)


@router.get("/anomalies")
def get_anomalies(
    severity: str | None = Query(default=None),
    category: str | None = Query(default=None),
    investigation_status: str | None = Query(default=None),
    current_user: User = Depends(require_roles("AICTE_ADMIN")),
    db: Session = Depends(get_db),
):
    items = list_anomalies(
        db,
        severity=severity,
        category=category,
        investigation_status=investigation_status,
    )
    return ok_response(items)


@router.patch("/anomalies/{anomaly_id}")
def review_anomaly(
    anomaly_id: int,
    payload: AnomalyUpdateRequest,
    current_user: User = Depends(require_roles("AICTE_ADMIN")),
    db: Session = Depends(get_db),
):
    anomaly = db.get(AnomalyRecord, anomaly_id)
    if not anomaly:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Anomaly record not found.")

    notes = payload.reviewer_notes.strip()
    if len(notes) < 3 or (payload.request_clarification and payload.investigation_status != "UNDER_REVIEW"):
        raise HTTPException(422, "Provide review notes and use Under review for clarification requests.")
    prev = {"investigation_status": anomaly.investigation_status}
    anomaly.investigation_status = payload.investigation_status
    anomaly.reviewer_notes = payload.reviewer_notes.strip()
    anomaly.reviewed_by_user_id = current_user.id
    if payload.request_clarification:
        request_case(db,current_user,"ANOMALY",anomaly.id,anomaly.institution_id,
                     f"Finding #{anomaly.id} · {anomaly.category.replace('_',' ').lower()}",notes)

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="ANOMALY",
        entity_id=anomaly.id,
        action="CLARIFICATION_REQUESTED" if payload.request_clarification else "ANOMALY_REVIEWED",
        reason=payload.reviewer_notes.strip(),
        previous_value=prev,
        new_value={"investigation_status": anomaly.investigation_status},
    )
    db.commit()
    return ok_response(
        {
            "id": anomaly.id,
            "investigation_status": anomaly.investigation_status,
            "reviewer_notes": anomaly.reviewer_notes,
        }
    )


@router.get("/quality-scores")
def national_quality_scores(
    current_user: User = Depends(require_roles("AICTE_ADMIN")),
    db: Session = Depends(get_db),
):
    return ok_response(get_all_institutions_quality_scores(db))




def forecast(history):
    """One-step least squares estimate using up to five actual cohort years."""
    from statistics import mean
    years=sorted(history)[-5:]
    if len(years)<3:
        return None
    mid=mean(years)
    average=mean(history[y] for y in years)
    slope=sum((y-mid)*(history[y]-average) for y in years)/sum((y-mid)**2 for y in years)
    target=years[-1]+1
    return dict(year=target,estimate=max(0,round(average+slope*(target-mid))),slope=round(slope,2))


@router.get("/outlook")
def outlook(user=Depends(require_roles("AICTE_ADMIN")),db: Session=Depends(get_db)):
    from collections import Counter,defaultdict
    from sqlalchemy import select,func
    from app.models.student import Enrolment,DuplicateFlag
    from app.models.institution import Institution
    from app.models.workflows import Case
    from app.services.intake_service import get_national_intake_compliance
    intake=defaultdict(list)
    for item in get_national_intake_compliance(db):
        intake[item["institution_id"]].append(item)
    cases=dict(db.execute(select(Case.institution_id,func.count()).where(Case.state!="CLOSED")
                          .group_by(Case.institution_id)).all())
    members=set()
    for col in (DuplicateFlag.primary_enrolment_id,DuplicateFlag.conflicting_enrolment_id):
        query=select(DuplicateFlag.id,Enrolment.institution_id).join(Enrolment,col==Enrolment.id).where(
            DuplicateFlag.investigation_status.in_(["OPEN","UNDER_REVIEW","CONFIRMED_DUPLICATE"]),
            DuplicateFlag.flag_type.in_(["CROSS_INSTITUTION","INTRA_INSTITUTION"]),
            Enrolment.enrolment_status=="ACTIVE")
        members.update(db.execute(query).all())
    overlaps=Counter(i for _,i in members)
    history=defaultdict(dict)
    for iid,year,n in db.execute(select(Enrolment.institution_id,Enrolment.admission_year,func.count())
          .where(Enrolment.enrolment_status.not_in(["REMOVED","PENDING_REVIEW"]),
                 Enrolment.admission_category!="TRANSFER")
          .group_by(Enrolment.institution_id,Enrolment.admission_year)):
        history[iid][year]=n
    results=[]
    for i in db.scalars(select(Institution).where(Institution.approval_status!="REMOVED").order_by(Institution.name)):
        courses=intake[i.id]
        seats=sum(c["total_permitted_seats"] for c in courses)
        enrolled=sum(c["actual_enrolment"] for c in courses)
        excess=sum(c["potential_excess"] for c in courses)
        violations=sum(c["potential_excess"]>0 for c in courses)
        score=min(40,violations*20)+min(35,overlaps[i.id]*15)+min(25,cases.get(i.id,0)*10)
        results.append(dict(id=i.id,name=i.name,code=i.aicte_code,state=i.state,status=i.approval_status,
             seats=seats,enrolled=enrolled,excess=excess,violations=violations,overlaps=overlaps[i.id],
             cases=cases.get(i.id,0),score=score,history=history[i.id],forecast=forecast(history[i.id])))
    return ok_response(results)
