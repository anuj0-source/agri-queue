"""Rule-based Intelligent Admission Anomaly Detection Engine (Feature 2).

Note: Findings assist human regulatory investigators and never automatically
accuse institutions of misconduct.
"""

from datetime import date, timedelta
import json
from typing import Any
from sqlalchemy import select, func, extract, or_
from sqlalchemy.orm import Session
from app.models.institution import Course, Institution
from app.models.intelligence import AnomalyRecord
from app.models.student import DuplicateFlag, Enrolment, StudentIdentity
from app.services.intake_service import get_national_intake_compliance


def _upsert_anomaly(
    db: Session,
    *,
    fingerprint: str,
    institution_id: int,
    category: str,
    severity: str,
    affected_records: list[str],
    reason: str,
    evidence: dict[str, Any],
    recommended_investigation: str,
) -> AnomalyRecord:
    existing = db.execute(
        select(AnomalyRecord).where(AnomalyRecord.fingerprint == fingerprint)
    ).scalar_one_or_none()
    if existing:
        if existing.investigation_status == "AUTO_CLEARED":
            existing.investigation_status = "OPEN"
            existing.reviewer_notes = None
        existing.severity = severity
        existing.affected_records_json = json.dumps(affected_records)
        existing.reason = reason
        existing.evidence_json = json.dumps(evidence)
        existing.recommended_investigation = recommended_investigation
        return existing

    record = AnomalyRecord(
        fingerprint=fingerprint,
        institution_id=institution_id,
        category=category,
        severity=severity,
        affected_records_json=json.dumps(affected_records),
        reason=reason,
        evidence_json=json.dumps(evidence),
        recommended_investigation=recommended_investigation,
        investigation_status="OPEN",
    )
    db.add(record)
    db.flush()
    return record


def scan_and_persist_anomalies(db: Session) -> list[dict[str, Any]]:
    """Run all rule-based anomaly checks across institutions and persist findings."""
    if db.get_bind().dialect.name == "postgresql":
        from sqlalchemy import text
        db.execute(text("select pg_advisory_xact_lock(381992)"))
    before = {a.id:(a.investigation_status,a.reason) for a in db.scalars(select(AnomalyRecord))}
    findings: list[AnomalyRecord] = []

    # 1. Excess Enrolment
    intake = get_national_intake_compliance(db)
    for item in intake:
        if item["potential_excess"] > 0:
            sev = "CRITICAL" if item["potential_excess"] >= 5 else "HIGH"
            findings.append(
                _upsert_anomaly(
                    db,
                    fingerprint=f"EXCESS:{item['institution_id']}:{item['course_id']}",
                    institution_id=item["institution_id"],
                    category="EXCESS_ENROLMENT",
                    severity=sev,
                    affected_records=[f"Course #{item['course_id']} ({item['academic_year']})"],
                    reason=(
                        f"{item['course_name']} ({item['branch']}) reports {item['actual_enrolment']} active "
                        f"students against {item['total_permitted_seats']} permitted seats "
                        f"(potential excess: {item['potential_excess']})."
                    ),
                    evidence={
                        "approved_intake": item["approved_intake"],
                        "permitted_supernumerary": item["permitted_additional_seats"],
                        "actual_enrolment": item["actual_enrolment"],
                        "potential_excess": item["potential_excess"],
                    },
                    recommended_investigation=(
                        "Verify supernumerary allotment letters, lateral entry orders, and withdrawal reconciliations."
                    ),
                )
            )

    # 2. Multiple Active Enrolments (from open DuplicateFlags)
    open_dups = db.execute(
        select(DuplicateFlag).where(DuplicateFlag.investigation_status.in_(["OPEN", "UNDER_REVIEW"]))
    ).scalars().all()
    for dup in open_dups:
        enr = db.get(Enrolment, dup.conflicting_enrolment_id)
        if not enr:
            continue
        if dup.flag_type in ("CROSS_INSTITUTION","INTRA_INSTITUTION"):
            original = db.get(Enrolment,dup.primary_enrolment_id)
            if (not original or original.enrolment_status != "ACTIVE" or
                    enr.enrolment_status not in ("ACTIVE","PENDING_REVIEW")):
                from app.services.audit_service import record_audit_event
                from app.services.admissions import notify
                dup.investigation_status = "AUTO_CLEARED"
                record_audit_event(db,actor_user_id=None,actor_role="SYSTEM",entity_type="DUPLICATE_FLAG",
                    entity_id=dup.id,action="OVERLAP_CLEARED",reason="Admissions no longer overlap")
                for iid in {enr.institution_id,original.institution_id if original else enr.institution_id}:
                    notify(db,"SYNC","",institution=iid)
                notify(db,"SYNC","")
                continue
        cat = (
            "REPEATED_DATA_INCONSISTENCIES"
            if dup.flag_type == "IDENTITY_CONFLICT"
            else "MULTIPLE_ACTIVE_ENROLMENTS"
        )
        findings.append(
            _upsert_anomaly(
                db,
                fingerprint=f"DUP:{dup.id}",
                institution_id=enr.institution_id,
                category=cat,
                severity="CRITICAL" if dup.flag_type == "CROSS_INSTITUTION" else "HIGH",
                affected_records=[f"APAAR {dup.masked_apaar}", f"Enrolment #{dup.conflicting_enrolment_id}"],
                reason=dup.reason,
                evidence={"duplicate_flag_id": dup.id, "flag_type": dup.flag_type},
                recommended_investigation=(
                    "Cross-check original Transfer Certificate / Migration Certificate and admission receipts."
                ),
            )
        )

    # 3. Unusual Withdrawal Patterns (>= 2 withdrawals and >= 25% withdrawal rate in a course)
    stats = db.execute(select(Course,func.count(Enrolment.id),
        func.count().filter(Enrolment.enrolment_status=="WITHDRAWN"))
        .join(Enrolment).group_by(Course.id).having(func.count(Enrolment.id)>=3)).all()
    for crs,total,n in stats:
        rate = n/total
        if n >= 2 and rate >= 0.25:
            withdrawn = db.scalars(select(Enrolment).where(
                Enrolment.course_id==crs.id, Enrolment.enrolment_status=="WITHDRAWN").limit(10)).all()
            findings.append(
                _upsert_anomaly(
                    db,
                    fingerprint=f"WITHDRAWAL:{crs.institution_id}:{crs.id}",
                    institution_id=crs.institution_id,
                    category="UNUSUAL_WITHDRAWAL_PATTERN",
                    severity="MEDIUM",
                    affected_records=[f"Enrolment #{e.id}" for e in withdrawn[:10]],
                    reason=(
                        f"{crs.course_name} ({crs.branch}, {crs.academic_year}) shows a "
                        f"{round(rate * 100, 1)}% withdrawal rate ({n} of {total} records)."
                    ),
                    evidence={"withdrawn_count": n, "total_records": total, "rate": round(rate, 3)},
                    recommended_investigation=(
                        "Review student exit interviews, fee refund compliance, and admission counseling logs."
                    ),
                )
            )

    # 4. Inconsistent Admission Dates
    future_cutoff = date.today() + timedelta(days=30)
    bad_dates = db.scalars(select(Enrolment).where(Enrolment.enrolment_status != "REMOVED",
                  or_(extract("year", Enrolment.admission_date) != Enrolment.admission_year,
                      Enrolment.admission_date > future_cutoff)))
    inst_bad_dates: dict[int, list[Enrolment]] = {}
    for enr in bad_dates:
        if enr.admission_date.year != enr.admission_year or enr.admission_date > future_cutoff:
            inst_bad_dates.setdefault(enr.institution_id, []).append(enr)

    for inst_id, bad_list in inst_bad_dates.items():
        findings.append(
            _upsert_anomaly(
                db,
                fingerprint=f"BAD_DATES:{inst_id}",
                institution_id=inst_id,
                category="INCONSISTENT_ADMISSION_DATES",
                severity="MEDIUM",
                affected_records=[f"Enrolment #{e.id}" for e in bad_list[:10]],
                reason=(
                    f"{len(bad_list)} enrolment record(s) have admission dates inconsistent with their "
                    f"recorded admission year or future-dated beyond 30 days."
                ),
                evidence={"count": len(bad_list)},
                recommended_investigation="Audit admission register timestamps and bulk upload date formatting.",
            )
        )

    findings.extend(peer_findings(db, intake))
    active = {a.id for a in findings}
    for a in db.scalars(select(AnomalyRecord)):
        if a.id not in active and a.investigation_status != "AUTO_CLEARED":
            a.investigation_status = "AUTO_CLEARED"
    db.flush()
    after = {a.id:(a.investigation_status,a.reason) for a in db.scalars(select(AnomalyRecord))}
    if before != after:
        from app.services.admissions import notify
        from app.services.audit_service import record_audit_event
        for key, (status, reason) in after.items():
            if before.get(key) != (status, reason):
                record_audit_event(db,actor_user_id=None,actor_role="SYSTEM",entity_type="ANOMALY",
                    entity_id=key,action="ANOMALY_RECONCILED",reason="Rule evaluation",
                    new_value={"investigation_status":status})
        notify(db,"SYNC","")
    return list_anomalies(db)


def list_anomalies(
    db: Session,
    *,
    severity: str | None = None,
    category: str | None = None,
    investigation_status: str | None = None,
) -> list[dict[str, Any]]:
    stmt = (
        select(AnomalyRecord, Institution)
        .join(Institution, AnomalyRecord.institution_id == Institution.id)
        .order_by(AnomalyRecord.detected_at.desc())
    )
    stmt = stmt.where(AnomalyRecord.investigation_status != 'AUTO_CLEARED')
    if severity:
        stmt = stmt.where(AnomalyRecord.severity == severity.upper())
    if category:
        stmt = stmt.where(AnomalyRecord.category == category.upper())
    if investigation_status:
        stmt = stmt.where(AnomalyRecord.investigation_status == investigation_status.upper())

    rows = db.execute(stmt).all()
    return [
        {
            "id": a.id,
            "institution_id": a.institution_id,
            "institution_name": inst.name,
            "aicte_code": inst.aicte_code,
            "category": a.category,
            "course_id": int(a.fingerprint.split(":")[-1]) if a.fingerprint.startswith(("EXCESS:", "WITHDRAWAL:", "PEER:")) else None,
            "severity": a.severity,
            "affected_records": json.loads(a.affected_records_json),
            "reason": a.reason,
            "evidence": json.loads(a.evidence_json),
            "recommended_investigation": a.recommended_investigation,
            "investigation_status": a.investigation_status,
            "reviewer_notes": a.reviewer_notes,
            "detected_at": a.detected_at.isoformat(),
        }
        for a, inst in rows
    ]


def peer_findings(db, intake=None):
    """Robust low-fill outliers among comparable programme/year cohorts."""
    from collections import defaultdict
    from statistics import median
    groups = defaultdict(list)
    for row in intake if intake is not None else get_national_intake_compliance(db):
        if row["total_permitted_seats"] >= 20 and row["actual_enrolment"] > 0:
            groups[row["course_name"].strip().casefold(), row["academic_year"]].append(row)
    for cohort in groups.values():
        if len(cohort) < 8 or len({r["institution_id"] for r in cohort}) < 5:
            continue
        rates = [100 * r["actual_enrolment"] / r["total_permitted_seats"] for r in cohort]
        center = median(rates)
        mad = median(abs(r - center) for r in rates)
        for r, rate in zip(cohort, rates):
            if center - rate < max(25, 3.5 * 1.4826 * mad):
                continue
            yield _upsert_anomaly(db, fingerprint=f"PEER:{r['course_id']}",
                institution_id=r["institution_id"], category="LOW_COHORT_FILL", severity="MEDIUM",
                affected_records=[r["branch"]], evidence=dict(median=center, mad=mad, sample=len(rates), rate=rate),
                reason=f"{r['course_name']} / {r['branch']} ({r['academic_year']}) filled {rate:.1f}% of seats. "
                       f"The median across {len(rates)} programme cohorts is {center:.1f}% (median absolute deviation {mad:.1f} points).",
                recommended_investigation="Check reporting deadlines, missing uploads and actual demand before taking action.")
