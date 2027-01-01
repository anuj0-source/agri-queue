"""National enrolment analytics, intake compliance, and audit log endpoints."""

import csv
import io
import openpyxl
from fastapi import APIRouter, Depends, HTTPException, Query, status
from fastapi.responses import PlainTextResponse, StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import require_roles
from app.core.responses import ok_response
from app.models.audit import AuditEvent
from app.models.institution import Course, Institution
from app.models.student import DuplicateFlag, Enrolment, StudentIdentity
from app.models.user import User
from app.services.anomaly_service import list_anomalies
from app.services.audit_service import verify_audit_chain
from app.services.intake_service import get_national_intake_compliance
from app.services.quality_service import get_all_institutions_quality_scores

router = APIRouter(prefix="/analytics", tags=["Analytics & Audit"])


@router.get("/national-overview")
def national_overview(
    current_user: User = Depends(require_roles("AICTE_ADMIN")),
    db: Session = Depends(get_db),
):
    total_institutions = db.execute(select(func.count(Institution.id)).where(Institution.approval_status != "REMOVED")).scalar_one()
    approved_institutions = db.execute(
        select(func.count(Institution.id)).where(Institution.approval_status == "APPROVED")
    ).scalar_one()
    total_enrolments = db.execute(select(func.count(Enrolment.id)).where(Enrolment.enrolment_status != "REMOVED")).scalar_one()
    unique_students = db.execute(select(func.count(func.distinct(Enrolment.student_identity_id))).where(Enrolment.enrolment_status != "REMOVED")).scalar_one()

    open_duplicates = db.execute(
        select(func.count(DuplicateFlag.id)).where(DuplicateFlag.investigation_status == "OPEN")
    ).scalar_one()

    intake_compliance = get_national_intake_compliance(db)
    excess_courses = [c for c in intake_compliance if c["potential_excess"] > 0]
    # Reuse the per-course counts instead of regrouping the entire enrolment table.
    from collections import Counter
    state_counts, course_enrol_counts, capacity = Counter(), Counter(), Counter()
    for item in intake_compliance:
        state_counts[item["state"]] += item["actual_enrolment"]
        course_enrol_counts[item["course_name"]] += item["actual_enrolment"]
        capacity[item["course_name"]] += item["total_permitted_seats"]
    active_enrolments = sum(state_counts.values())
    institutions = db.execute(select(Institution.state,func.count()).where(
        Institution.approval_status != "REMOVED").group_by(Institution.state))
    state_rows = sorted(((st,n,state_counts[st]) for st,n in institutions),key=lambda r:-r[2])
    course_rows = sorted(capacity.items())

    return ok_response(
        {
            "kpis": {
                "total_institutions": total_institutions,
                "approved_institutions": approved_institutions,
                "total_student_records": total_enrolments,
                "active_enrolments": active_enrolments,
                "unique_apaar_identities": unique_students,
                "open_duplicate_flags": open_duplicates,
                "courses_with_excess_enrolment": len(excess_courses),
            },
            "state_distribution": [
                {
                    "state": st,
                    "institutions": inst_cnt,
                    "enrolments": enr_cnt,
                }
                for st, inst_cnt, enr_cnt in state_rows
            ],
            "course_distribution": [
                {
                    "course_name": cname,
                    "permitted_seats": int(perm),
                    "active_enrolments": int(course_enrol_counts.get(cname, 0)),
                }
                for cname, perm in course_rows
            ],
            "intake_compliance": intake_compliance,
        }
    )


@router.get("/audit-events")
def list_audit_events(
    entity_type: str | None = Query(default=None),
    entity_id: str | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    stmt = select(AuditEvent).order_by(AuditEvent.sequence_no.desc())
    if entity_type:
        stmt = stmt.where(AuditEvent.entity_type == entity_type.upper())
    if entity_id:
        stmt = stmt.where(AuditEvent.entity_id == str(entity_id))
    if current_user.role == "INSTITUTION_ADMIN":
        from sqlalchemy import cast, String
        inst_enrolment_ids = select(cast(Enrolment.id,String)).where(
            Enrolment.institution_id == current_user.institution_id
        )
        stmt = stmt.where(
            (AuditEvent.actor_user_id == current_user.id)
            | (
                (AuditEvent.entity_type == "ENROLMENT")
                & (AuditEvent.entity_id.in_(inst_enrolment_ids))
            )
        )

    events = db.execute(stmt.limit(limit)).scalars().all()
    return ok_response(
        [
            {
                "sequence_no": ev.sequence_no,
                "actor_user_id": ev.actor_user_id,
                "actor_role": ev.actor_role,
                "entity_type": ev.entity_type,
                "entity_id": ev.entity_id,
                "action": ev.action,
                "reason": ev.reason,
                "previous_value_json": ev.previous_value_json,
                "new_value_json": ev.new_value_json,
                "prev_hash": ev.prev_hash,
                "event_hash": ev.event_hash,
                "created_at": ev.created_at.isoformat(),
            }
            for ev in events
        ]
    )


@router.get("/audit-verify-chain")
def check_audit_chain(
    current_user: User = Depends(require_roles("AICTE_ADMIN")),
    db: Session = Depends(get_db),
):
    return ok_response(verify_audit_chain(db))


def _build_report_sheets(db: Session, report_type: str, current_user: User) -> list[tuple[str, list[str], list[list[object]]]]:
    sheets: list[tuple[str, list[str], list[list[object]]]] = []
    is_aicte = current_user.role == "AICTE_ADMIN"

    if report_type in ("institution", "executive_bundle"):
        insts = (
            db.execute(select(Institution).order_by(Institution.name.asc())).scalars().all()
            if is_aicte
            else ([db.get(Institution, current_user.institution_id)] if current_user.institution_id else [])
        )
        sheets.append(
            (
                "Institutions",
                ["AICTE Code", "Name", "Type", "State", "District", "Approval Status"],
                [[i.aicte_code, i.name, i.institution_type, i.state, i.district, i.approval_status] for i in insts if i],
            )
        )

    if report_type in ("compliance", "executive_bundle"):
        rows = get_national_intake_compliance(db)
        if not is_aicte:
            rows = [r for r in rows if r["institution_id"] == current_user.institution_id]
        sheets.append(
            (
                "Intake_Compliance",
                [
                    "Institution",
                    "Course",
                    "Branch",
                    "Academic Year",
                    "Approved Intake",
                    "Permitted Supernumerary",
                    "Actual Enrolment",
                    "Potential Excess",
                    "Compliance Status",
                ],
                [
                    [
                        r["institution_name"],
                        r["course_name"],
                        r["branch"],
                        r["academic_year"],
                        r["approved_intake"],
                        r["permitted_additional_seats"],
                        r["actual_enrolment"],
                        r["potential_excess"],
                        r["compliance_status"],
                    ]
                    for r in rows
                ],
            )
        )

    if report_type in ("anomalies", "executive_bundle") and is_aicte:
        anoms = list_anomalies(db)
        sheets.append(
            (
                "Anomalies",
                ["ID", "Institution", "Category", "Severity", "Status", "Reason"],
                [[a["id"], a["institution_name"], a["category"], a["severity"], a["investigation_status"], a["reason"]] for a in anoms],
            )
        )

    if report_type in ("quality_scores", "executive_bundle") and is_aicte:
        qscores = get_all_institutions_quality_scores(db)
        sheets.append(
            (
                "Data_Quality_Scores",
                ["Institution", "State", "Overall Score (%)", "Rating", "Top Recommendation"],
                [[q["institution_name"], q["state"], q["overall_score"], q["rating"], (q["improvements"] or [""])[0]] for q in qscores],
            )
        )

    if report_type == "progress":
        from app.models.workflows import Progress
        stmt = (select(Institution.name, Enrolment.institution_student_id, Course.course_name, Course.branch,
                       Enrolment.academic_year, Enrolment.enrolment_status, Enrolment.current_semester,
                       Progress.mode, Progress.backlogs, Progress.award, Progress.graduated, Progress.alumni, Progress.serial)
                .select_from(Enrolment).join(Progress,Progress.enrolment_id==Enrolment.id)
                .join(Institution,Institution.id==Enrolment.institution_id).join(Course, Course.id==Enrolment.course_id)
                .where(Enrolment.enrolment_status != "REMOVED")
                .order_by(Institution.name, Enrolment.institution_student_id))
        if not is_aicte:
            stmt = stmt.where(Enrolment.institution_id == current_user.institution_id)
        sheets.append(("Academic_progress", ["Institution", "Student ID", "Programme", "Branch", "Cohort",
                       "Status", "Semester", "Progression", "Backlogs", "Award", "Graduation date",
                       "Alumni destination", "Certificate serial"], [list(row) for row in db.execute(stmt)]))

    if report_type == "enrolment":
        stmt = (
            select(Enrolment, StudentIdentity, Institution, Course)
            .join(StudentIdentity, Enrolment.student_identity_id == StudentIdentity.id)
            .join(Institution, Enrolment.institution_id == Institution.id)
            .join(Course, Enrolment.course_id == Course.id)
        )
        if not is_aicte:
            stmt = stmt.where(Enrolment.institution_id == current_user.institution_id)
        rows = db.execute(stmt.order_by(Enrolment.created_at.desc())).all()
        sheets.append(
            (
                "Enrolments",
                [
                    "Masked APAAR",
                    "Student Name",
                    "Institution",
                    "Course",
                    "Branch",
                    "Academic Year",
                    "Enrolment Status",
                    "Validation Status",
                ],
                [
                    [
                        s.masked_apaar,
                        e.submitted_name,
                        i.name,
                        c.course_name,
                        c.branch,
                        e.academic_year,
                        e.enrolment_status,
                        e.validation_status,
                    ]
                    for e, s, i, c in rows
                ],
            )
        )

    return sheets


@router.get("/reports/export")
def export_regulatory_report(
    report_type: str = Query(
        default="enrolment",
        pattern="^(enrolment|progress|institution|compliance|anomalies|quality_scores|executive_bundle)$",
    ),
    format: str = Query(default="csv", pattern="^(csv|xlsx)$"),
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    if report_type in ("anomalies", "quality_scores") and current_user.role != "AICTE_ADMIN":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="National anomaly and quality comparison reports are restricted to AICTE administrators.",
        )

    def cells(row):
        return ["'" + v if isinstance(v,str) and v.lstrip().startswith(("=", "+", "-", "@")) else v for v in row]

    sheets = _build_report_sheets(db, report_type, current_user)
    if format == "xlsx" or report_type == "executive_bundle":
        wb = openpyxl.Workbook()
        wb.remove(wb.active)
        for title, headers, data_rows in sheets:
            ws = wb.create_sheet(title=title[:31])
            ws.append(headers)
            for row in data_rows:
                ws.append(cells(row))
        buf = io.BytesIO()
        wb.save(buf)
        buf.seek(0)
        return StreamingResponse(
            buf,
            media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            headers={"Content-Disposition": f"attachment; filename=vidya_setu_{report_type}_report.xlsx"},
        )

    _title, headers, data_rows = sheets[0]
    out = io.StringIO()
    writer = csv.writer(out)
    writer.writerow(headers)
    for row in data_rows:
        writer.writerow(cells(row))

    return PlainTextResponse(
        content=out.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": f"attachment; filename=vidya_setu_{report_type}_report.csv"},
    )
