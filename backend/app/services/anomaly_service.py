"""Rule-based Intelligent Admission Anomaly Detection Engine (Feature 2).

Note: Findings assist human regulatory investigators and never automatically
accuse institutions of misconduct.
"""

from datetime import date, timedelta
import json
from typing import Any
from sqlalchemy import select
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


def flag_card_mismatch(db: Session, enrolment: Enrolment, review_id: int, version: int, checks: dict):
    """Retain historical review evidence, without the scan, OCR text or full identity."""
    return _upsert_anomaly(
        db, fingerprint=f"CARD:{review_id}:{version}", institution_id=enrolment.institution_id,
        category="CARD_DATA_MISMATCH", severity="MEDIUM",
        affected_records=[f"Enrolment #{enrolment.id}"],
        reason="A submitted card differed from enrolment data. OCR can misread a scan.",
        evidence={"review_id": review_id, "submission_version": version, "fields": [
            key for key, value in checks.items() if value == "MISMATCH"
        ]},
        recommended_investigation="Check the latest institution review and corrected submissions.",
    )


def scan_and_persist_anomalies(db: Session) -> list[dict[str, Any]]:
    """Run all rule-based anomaly checks across institutions and persist findings."""
    findings: list[AnomalyRecord] = []

    # 1. Excess Enrolment
    for item in get_national_intake_compliance(db):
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
    courses = db.execute(select(Course)).scalars().all()
    for crs in courses:
        enrs = db.execute(select(Enrolment).where(Enrolment.course_id == crs.id)).scalars().all()
        if len(enrs) < 3:
            continue
        withdrawn = [e for e in enrs if e.enrolment_status == "WITHDRAWN"]
        rate = len(withdrawn) / len(enrs)
        if len(withdrawn) >= 2 and rate >= 0.25:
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
                        f"{round(rate * 100, 1)}% withdrawal rate ({len(withdrawn)} of {len(enrs)} records)."
                    ),
                    evidence={"withdrawn_count": len(withdrawn), "total_records": len(enrs), "rate": round(rate, 3)},
                    recommended_investigation=(
                        "Review student exit interviews, fee refund compliance, and admission counseling logs."
                    ),
                )
            )

    # 4. Inconsistent Admission Dates
    future_cutoff = date.today() + timedelta(days=30)
    bad_dates = db.execute(select(Enrolment)).scalars().all()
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

    # 5. Repeated APAAR Verification Mismatches per Institution
    mismatch_rows = db.execute(
        select(Enrolment, StudentIdentity)
        .join(StudentIdentity, Enrolment.student_identity_id == StudentIdentity.id)
        .where(StudentIdentity.apaar_verification_status == "MISMATCH_FLAGGED")
    ).all()
    inst_mismatches: dict[int, list[str]] = {}
    for enr, ident in mismatch_rows:
        inst_mismatches.setdefault(enr.institution_id, []).append(ident.masked_apaar)
    for inst_id, masked_list in inst_mismatches.items():
        findings.append(
            _upsert_anomaly(
                db,
                fingerprint=f"MISMATCH:{inst_id}",
                institution_id=inst_id,
                category="REPEATED_DATA_INCONSISTENCIES",
                severity="HIGH",
                affected_records=masked_list[:10],
                reason=(
                    f"{len(masked_list)} student record(s) failed APAAR demographic consistency against "
                    f"the configured identity directory."
                ),
                evidence={"mismatch_count": len(masked_list)},
                recommended_investigation="Verify government ID / Aadhaar-seeded APAAR name and DOB records.",
            )
        )

    db.flush()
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
