"""Controlled Natural Language Analytics Assistant (Feature 8).

Security guarantee: Never generates or executes raw SQL. Maps natural-language
intents strictly to permission-checked backend query templates.
"""

from typing import Any
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from app.models.institution import Course, Institution
from app.models.intelligence import AnomalyRecord
from app.models.student import DuplicateFlag, Enrolment, StudentIdentity
from app.models.user import User
from app.services.audit_service import record_audit_event
from app.services.intake_service import get_national_intake_compliance
from app.services.quality_service import get_all_institutions_quality_scores


def execute_nl_analytics_query(
    db: Session,
    *,
    user: User,
    question: str,
) -> dict[str, Any]:
    """Classify user query into an approved template and execute with RBAC checks."""
    q = question.strip().lower()
    scoped_inst_id = user.institution_id if user.role == "INSTITUTION_ADMIN" else None

    if any(kw in q for kw in ("excess", "over intake", "over-intake", "exceed", "capacity")):
        template_id = "EXCESS_ENROLMENT"
        rows = get_national_intake_compliance(db)
        if scoped_inst_id is not None:
            rows = [r for r in rows if r["institution_id"] == scoped_inst_id]
        excess = [r for r in rows if r["potential_excess"] > 0]
        table_rows = [
            {
                "institution": r["institution_name"],
                "course": f"{r['course_name']} ({r['branch']})",
                "academic_year": r["academic_year"],
                "permitted_seats": r["total_permitted_seats"],
                "actual_enrolment": r["actual_enrolment"],
                "potential_excess": r["potential_excess"],
            }
            for r in excess
        ]
        summary = (
            f"Found {len(excess)} course(s) with actual active enrolment exceeding permitted seats."
            if excess
            else "No courses currently exceed their permitted regular + supernumerary intake."
        )
        chart = [
            {"label": f"{r['institution_name'][:14]} ({r['course_name']})", "value": r["potential_excess"]}
            for r in excess
        ]

    elif any(kw in q for kw in ("declining", "decline", "drop", "decreasing")):
        template_id = "DECLINING_ENROLMENT"
        stmt = (
            select(Institution.id, Institution.name, Enrolment.academic_year, func.count(Enrolment.id))
            .join(Enrolment, Enrolment.institution_id == Institution.id)
            .where(Enrolment.enrolment_status == "ACTIVE")
            .group_by(Institution.id, Institution.name, Enrolment.academic_year)
            .order_by(Institution.name.asc(), Enrolment.academic_year.asc())
        )
        if scoped_inst_id is not None:
            stmt = stmt.where(Institution.id == scoped_inst_id)

        hist: dict[str, list[tuple[str, int]]] = {}
        for _iid, iname, ay, cnt in db.execute(stmt).all():
            hist.setdefault(iname, []).append((ay, int(cnt)))

        table_rows = []
        for iname, series in hist.items():
            if len(series) >= 2 and series[-1][1] < series[0][1]:
                table_rows.append(
                    {
                        "institution": iname,
                        "earliest_year": f"{series[0][0]} ({series[0][1]})",
                        "latest_year": f"{series[-1][0]} ({series[-1][1]})",
                        "change": series[-1][1] - series[0][1],
                    }
                )
        summary = (
            f"Identified {len(table_rows)} institution(s) showing a declining active enrolment trajectory across academic years."
        )
        chart = [{"label": r["institution"][:18], "value": abs(r["change"])} for r in table_rows]

    elif any(kw in q for kw in ("pending", "unverified", "apaar verification")):
        template_id = "PENDING_APAAR_VERIFICATIONS"
        stmt = (
            select(Institution.name, func.count(func.distinct(StudentIdentity.id)))
            .join(Enrolment, Enrolment.institution_id == Institution.id)
            .join(StudentIdentity, Enrolment.student_identity_id == StudentIdentity.id)
            .where(StudentIdentity.apaar_verification_status == "PENDING_VERIFICATION")
            .group_by(Institution.name)
            .order_by(func.count(func.distinct(StudentIdentity.id)).desc())
        )
        if scoped_inst_id is not None:
            stmt = stmt.where(Institution.id == scoped_inst_id)
        rows = db.execute(stmt).all()
        table_rows = [{"institution": name, "pending_apaar_identities": int(cnt)} for name, cnt in rows]
        summary = f"Found {sum(r['pending_apaar_identities'] for r in table_rows)} unique student identities in PENDING_VERIFICATION across {len(table_rows)} institution(s)."
        chart = [{"label": r["institution"][:18], "value": r["pending_apaar_identities"]} for r in table_rows]

    elif any(kw in q for kw in ("duplicate", "overlap", "conflict")):
        template_id = "DUPLICATE_ENROLMENT_REPORT"
        flags = db.execute(select(DuplicateFlag).order_by(DuplicateFlag.created_at.desc())).scalars().all()
        table_rows = []
        for f in flags:
            p = db.get(Enrolment, f.primary_enrolment_id)
            c = db.get(Enrolment, f.conflicting_enrolment_id)
            if not p or not c:
                continue
            if scoped_inst_id is not None and p.institution_id != scoped_inst_id and c.institution_id != scoped_inst_id:
                continue
            inst1 = db.get(Institution, p.institution_id)
            inst2 = db.get(Institution, c.institution_id)
            table_rows.append(
                {
                    "masked_apaar": f.masked_apaar,
                    "flag_type": f.flag_type,
                    "severity": f.severity,
                    "primary_institution": inst1.name if inst1 else "",
                    "conflicting_institution": "Restricted"
                    if (scoped_inst_id is not None and c.institution_id != scoped_inst_id)
                    else (inst2.name if inst2 else ""),
                    "status": f.investigation_status,
                }
            )
        summary = f"Retrieved {len(table_rows)} duplicate/consistency flag(s) requiring regulatory review."
        chart = []

    elif any(kw in q for kw in ("quality", "score")):
        template_id = "DATA_QUALITY_RANKING"
        if scoped_inst_id is not None:
            all_scores = [s for s in get_all_institutions_quality_scores(db) if s["institution_id"] == scoped_inst_id]
        else:
            all_scores = sorted(get_all_institutions_quality_scores(db), key=lambda x: x["overall_score"])
        table_rows = [
            {
                "institution": s["institution_name"],
                "state": s["state"],
                "overall_score": s["overall_score"],
                "rating": s["rating"],
            }
            for s in all_scores
        ]
        summary = f"Computed internal data quality indicators for {len(table_rows)} institution(s)."
        chart = [{"label": r["institution"][:18], "value": r["overall_score"]} for r in table_rows]

    elif any(kw in q for kw in ("anomal", "fraud", "suspicious")):
        template_id = "OPEN_ANOMALIES"
        stmt = (
            select(AnomalyRecord, Institution)
            .join(Institution, AnomalyRecord.institution_id == Institution.id)
            .order_by(AnomalyRecord.detected_at.desc())
        )
        if scoped_inst_id is not None:
            stmt = stmt.where(AnomalyRecord.institution_id == scoped_inst_id)
        rows = db.execute(stmt).all()
        table_rows = [
            {
                "institution": inst.name,
                "category": a.category,
                "severity": a.severity,
                "status": a.investigation_status,
                "reason": a.reason,
            }
            for a, inst in rows
        ]
        summary = f"Found {len(table_rows)} flagged anomaly case(s) for investigator review."
        chart = []

    else:
        # Regional or national top courses template
        template_id = "REGIONAL_COURSE_DEMAND"
        all_states = db.execute(select(func.distinct(Institution.state))).scalars().all()
        matched_state = next((st for st in all_states if st.lower() in q), None)

        stmt = (
            select(Course.course_name, Course.branch, Institution.state, func.count(Enrolment.id))
            .join(Enrolment, Enrolment.course_id == Course.id)
            .join(Institution, Enrolment.institution_id == Institution.id)
            .where(Enrolment.enrolment_status == "ACTIVE")
            .group_by(Course.course_name, Course.branch, Institution.state)
            .order_by(func.count(Enrolment.id).desc())
        )
        if matched_state:
            stmt = stmt.where(Institution.state == matched_state)
        if scoped_inst_id is not None:
            stmt = stmt.where(Institution.id == scoped_inst_id)

        rows = db.execute(stmt).all()
        table_rows = [
            {
                "course": f"{cname} ({branch})",
                "state": st,
                "active_enrolments": int(cnt),
            }
            for cname, branch, st, cnt in rows
        ]
        scope_text = f"in {matched_state}" if matched_state else "across registered states"
        summary = f"Top course enrolments {scope_text} ({len(table_rows)} course-region segment(s))."
        chart = [{"label": f"{r['course'][:14]} ({r['state'][:4]})", "value": r["active_enrolments"]} for r in table_rows[:6]]

    record_audit_event(
        db,
        actor_user_id=user.id,
        actor_role=user.role,
        entity_type="NL_ANALYTICS_QUERY",
        entity_id=template_id,
        action="NL_QUERY_EXECUTED",
        reason=f"Executed controlled template '{template_id}' for query: {question[:120]}",
    )
    db.commit()

    return {
        "question": question,
        "matched_template": template_id,
        "answer_summary": summary,
        "columns": list(table_rows[0].keys()) if table_rows else [],
        "rows": table_rows,
        "chart_series": chart,
        "safety_notice": (
            "Executed via permission-checked controlled query template; unrestricted LLM SQL execution is disabled."
        ),
    }
