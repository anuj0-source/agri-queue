"""Phase 3 Intelligence endpoints: Anomalies, Quality Comparison, Predictive & NL Analytics."""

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
from app.services.nl_analytics_service import execute_nl_analytics_query
from app.services.predictive_service import compute_predictive_analytics
from app.services.quality_service import get_all_institutions_quality_scores

router = APIRouter(prefix="/intelligence", tags=["Phase 3 Intelligence"])


class AnomalyUpdateRequest(BaseModel):
    investigation_status: Literal["UNDER_REVIEW", "DISMISSED_EXPLAINED", "ESCALATED"]
    reviewer_notes: str = Field(min_length=3, max_length=1000)


class NLQueryRequest(BaseModel):
    question: str = Field(min_length=3, max_length=500)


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

    prev = {"investigation_status": anomaly.investigation_status}
    anomaly.investigation_status = payload.investigation_status
    anomaly.reviewer_notes = payload.reviewer_notes.strip()
    anomaly.reviewed_by_user_id = current_user.id

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="ANOMALY",
        entity_id=anomaly.id,
        action="ANOMALY_REVIEWED",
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


@router.get("/predictive-analytics")
def predictive_analytics(
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    scoped_inst = current_user.institution_id if current_user.role == "INSTITUTION_ADMIN" else None
    return ok_response(compute_predictive_analytics(db, institution_id=scoped_inst))


@router.post("/nl-query")
def nl_analytics_assistant(
    payload: NLQueryRequest,
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    result = execute_nl_analytics_query(db, user=current_user, question=payload.question)
    return ok_response(result)
