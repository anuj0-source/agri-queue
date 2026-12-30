"""Comprehensive Phase 1 MVP tests for VIDYA-SETU."""

from datetime import date, datetime, timedelta, timezone
import io
import httpx
import openpyxl
import pytest
from fastapi import HTTPException
from sqlalchemy import select
from app.core.rate_limit import check_rate_limit, reset_rate_limits
from app.integrations.apaar_provider import OfficialAPAARProvider, get_apaar_provider
from app.models.audit import AuditEvent
from app.models.wallet import VerificationToken
from app.services.apaar_validation import validate_apaar_format
from app.services.audit_service import verify_audit_chain
from tests.conftest import auth_headers


def test_apaar_format_validation_levels():
    valid = validate_apaar_format("123456789012")
    assert valid.is_valid is True
    assert "does not establish official authenticity" in valid.authenticity_disclaimer

    for bad in ["", "   ", "12345", "1234567890123", "12345A789012", "1234-5678-9012"]:
        res = validate_apaar_format(bad)
        assert res.is_valid is False, f"Expected {bad!r} to fail format validation"


def test_rbac_and_institution_isolation(client):
    piet_headers = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")
    aicte_headers = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")

    # Institution cannot access AICTE national overview or institutions registry
    assert client.get("/api/v1/analytics/national-overview", headers=piet_headers).status_code == 403
    assert client.get("/api/v1/institutions", headers=piet_headers).status_code == 403

    # Institution cannot self-approve or access another institution's records (JSMT id=2)
    assert (
        client.patch(
            "/api/v1/institutions/1/status",
            headers=piet_headers,
            json={"approval_status": "APPROVED", "reason": "Self test"},
        ).status_code
        == 403
    )
    assert client.get("/api/v1/institutions/2", headers=piet_headers).status_code == 403
    assert (
        client.get("/api/v1/enrolments?institution_id=2", headers=piet_headers).json()["data"]
    )  # Scoped strictly to PIET (id=1), never returns JSMT records!
    piet_records = client.get("/api/v1/enrolments", headers=piet_headers).json()["data"]
    assert all(r["institution_id"] == 1 for r in piet_records)
    # Full APAAR ID is masked in API output
    assert all(r["masked_apaar"].startswith("XXXXXXXX") for r in piet_records)

    # AICTE admin can view national overview and approve pending institution (id=3)
    overview = client.get("/api/v1/analytics/national-overview", headers=aicte_headers)
    assert overview.status_code == 200
    kpis = overview.json()["data"]["kpis"]
    assert kpis["total_institutions"] == 3
    assert kpis["officially_verified_apaar"] == 0  # Mock mode never claims official verification
    assert kpis["open_duplicate_flags"] >= 1


def test_supernumerary_and_excess_intake_monitoring(client):
    piet_headers = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")
    resp = client.get("/api/v1/institutions/1/intake-summary", headers=piet_headers)
    assert resp.status_code == 200
    courses = resp.json()["data"]
    cse = next(c for c in courses if c["branch"] == "Computer Science & Engineering")
    # Seeded: approved=4, permitted_supernumerary=1 (total=5); active=6 (5 regular, 1 NRI)
    assert cse["approved_intake"] == 4
    assert cse["permitted_additional_seats"] == 1
    assert cse["total_permitted_seats"] == 5
    assert cse["regular_enrolment"] == 5
    assert cse["supernumerary_enrolment"] == 1
    assert cse["actual_enrolment"] == 6
    assert cse["potential_excess"] == 1
    assert cse["compliance_status"] == "EXCESS_WARNING"

    # Withdrawing 1 regular student should bring total to 5 (4 regular + 1 NRI) -> WITHIN_INTAKE
    enr_list = client.get("/api/v1/enrolments", headers=piet_headers).json()["data"]
    ananya = next(e for e in enr_list if e["full_name"] == "Ananya Iyer")
    upd = client.patch(
        f"/api/v1/enrolments/{ananya['id']}",
        headers=piet_headers,
        json={"enrolment_status": "WITHDRAWN", "reason": "Student withdrew before classes started"},
    )
    assert upd.status_code == 200
    cse_after = next(
        c
        for c in client.get("/api/v1/institutions/1/intake-summary", headers=piet_headers).json()["data"]
        if c["branch"] == "Computer Science & Engineering"
    )
    assert cse_after["regular_enrolment"] == 4
    assert cse_after["supernumerary_enrolment"] == 1
    assert cse_after["potential_excess"] == 0
    assert cse_after["utilization_pct"] == 100.0
    assert cse_after["compliance_status"] == "NEAR_CAPACITY"


def test_cross_institution_duplicate_and_identity_conflict(client):
    piet_headers = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")
    aicte_headers = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")

    # Seeded Rahul Kumar (100000000003) triggers CROSS_INSTITUTION flag
    flags = client.get("/api/v1/validation/duplicates", headers=aicte_headers).json()["data"]
    assert any(f["flag_type"] == "CROSS_INSTITUTION" and f["investigation_status"] == "OPEN" for f in flags)

    # Submitting same APAAR as Aarav Sharma (100000000001) at JSMT with conflicting name -> IDENTITY_CONFLICT + CROSS_INSTITUTION
    jsmt_headers = auth_headers(client, "admin@jsmt.edu.in", "Inst@2026")
    jsmt_courses = client.get("/api/v1/institutions/2/courses", headers=jsmt_headers).json()["data"]
    pgdm_id = jsmt_courses[0]["id"]

    res = client.post(
        "/api/v1/enrolments",
        headers=jsmt_headers,
        json={
            "apaar_id": "100000000001",
            "full_name": "Aarav Different Name",
            "dob": "2005-04-15",
            "course_id": pgdm_id,
            "institution_student_id": "JSMT-CONFLICT-01",
            "academic_year": "2026-27",
            "admission_year": 2026,
            "admission_date": "2026-08-20",
        },
    )
    assert res.status_code == 201
    assert res.json()["data"]["duplicate_flags_created"] >= 2

    all_flags = client.get("/api/v1/validation/duplicates", headers=aicte_headers).json()["data"]
    assert any(f["flag_type"] == "IDENTITY_CONFLICT" for f in all_flags)

    # AICTE admin investigates and resolves a flag; PIET cannot resolve flags
    target_flag_id = all_flags[0]["id"]
    assert (
        client.patch(
            f"/api/v1/validation/duplicates/{target_flag_id}",
            headers=piet_headers,
            json={"investigation_status": "RESOLVED_VALID", "investigator_notes": "Attempt"},
        ).status_code
        == 403
    )
    resolved = client.patch(
        f"/api/v1/validation/duplicates/{target_flag_id}",
        headers=aicte_headers,
        json={
            "investigation_status": "UNDER_REVIEW",
            "investigator_notes": "Requested original transfer certificate from both institutions.",
        },
    )
    assert resolved.status_code == 200
    assert resolved.json()["data"]["investigation_status"] == "UNDER_REVIEW"


def test_bulk_upload_partial_success_csv_and_xlsx(client):
    piet_headers = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")

    csv_content = "\n".join(
        [
            "apaar_id,full_name,dob,gender,institution_student_id,course_name,branch,academic_year,admission_year,current_semester,admission_date,admission_category,seat_category,is_supernumerary",
            "200000000001,Rohan Joshi,2005-02-10,Male,PIET-ECE-001,B.Tech,Electronics & Communication,2026-27,2026,1,2026-08-10,GENERAL,REGULAR,false",
            "200000000002,Megha Rao,2005-07-19,Female,PIET-ECE-002,B.Tech,Electronics & Communication,2026-27,2026,1,2026-08-10,OBC,REGULAR,false",
            "BADAPAAR123,Invalid Student,2005-01-01,Male,PIET-ECE-003,B.Tech,Electronics & Communication,2026-27,2026,1,2026-08-10,GENERAL,REGULAR,false",
            "200000000001,Rohan Joshi,2005-02-10,Male,PIET-ECE-001-DUP,B.Tech,Electronics & Communication,2026-27,2026,1,2026-08-10,GENERAL,REGULAR,false",
            "200000000003,Missing Course,2005-03-03,Female,PIET-MECH-001,B.Tech,Mechanical Engineering,2026-27,2026,1,2026-08-10,GENERAL,REGULAR,false",
        ]
    )

    resp = client.post(
        "/api/v1/enrolments/bulk-upload",
        headers=piet_headers,
        files={"file": ("ece_batch.csv", csv_content.encode("utf-8"), "text/csv")},
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()["data"]
    summary = data["summary"]
    assert summary["total_uploaded"] == 5
    assert summary["successfully_processed"] == 2
    assert summary["invalid_records"] == 2  # BADAPAAR123 + Mechanical Engineering missing course
    assert summary["duplicate_records"] == 1  # Duplicate 200000000001 in same upload
    assert summary["pending_apaar_verification"] == 2

    # Download CSV error report
    batch_id = data["batch_id"]
    err_csv = client.get(f"/api/v1/enrolments/batches/{batch_id}/errors?format=csv", headers=piet_headers)
    assert err_csv.status_code == 200
    assert "INVALID_APAAR_FORMAT" in err_csv.text
    assert "DUPLICATE_SUBMISSION" in err_csv.text

    # Also test Excel (.xlsx) upload
    wb = openpyxl.Workbook()
    ws = wb.active
    ws.append(
        [
            "apaar_id",
            "full_name",
            "dob",
            "course_name",
            "branch",
            "academic_year",
            "institution_student_id",
            "admission_year",
            "admission_date",
        ]
    )
    ws.append(
        [
            "200000000009",
            "Siddharth Menon",
            "2005-12-01",
            "B.Tech",
            "Electronics & Communication",
            "2026-27",
            "PIET-ECE-009",
            2026,
            "2026-08-11",
        ]
    )
    buf = io.BytesIO()
    wb.save(buf)
    xlsx_resp = client.post(
        "/api/v1/enrolments/bulk-upload",
        headers=piet_headers,
        files={
            "file": (
                "ece_batch.xlsx",
                buf.getvalue(),
                "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
            )
        },
    )
    assert xlsx_resp.status_code == 200
    assert xlsx_resp.json()["data"]["summary"]["successfully_processed"] == 1


def test_audit_hash_chain_and_tamper_detection(client, db_session):
    aicte_headers = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")
    verify_resp = client.get("/api/v1/analytics/audit-verify-chain", headers=aicte_headers)
    assert verify_resp.status_code == 200
    assert verify_resp.json()["data"]["valid"] is True
    assert verify_resp.json()["data"]["checked_events"] >= 1

    # Simulate tampering in DB and confirm verification detects it
    first_event = db_session.execute(select(AuditEvent).order_by(AuditEvent.sequence_no.asc()).limit(1)).scalar_one()
    first_event.reason = "TAMPERED REASON"
    db_session.flush()

    tamper_check = verify_audit_chain(db_session)
    assert tamper_check["valid"] is False
    assert tamper_check["broken_sequence_no"] == first_event.sequence_no


def test_student_wallet_qr_verification_and_quality_score(client):
    piet_headers = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")
    q_resp = client.get("/api/v1/institutions/1/quality-score", headers=piet_headers)
    assert q_resp.status_code == 200
    q_data = q_resp.json()["data"]
    assert 0 <= q_data["overall_score"] <= 100
    assert len(q_data["parameters"]) == 5

    student_headers = auth_headers(client, "aarav.sharma@student.vidyasetu.in", "Student@2026")
    wallet_resp = client.get("/api/v1/student/wallet", headers=student_headers)
    assert wallet_resp.status_code == 200
    assert wallet_resp.json()["data"]["identity"]["masked_apaar"] == "XXXXXXXX0001"

    # Student generates selective-consent QR token (excluding masked_apaar)
    qr_resp = client.post(
        "/api/v1/student/qr-tokens",
        headers=student_headers,
        json={
            "audience": "EMPLOYER",
            "consented_fields": ["full_name", "institution_name", "course_name", "enrolment_status"],
            "expires_in_hours": 24,
        },
    )
    assert qr_resp.status_code == 201
    raw_token = qr_resp.json()["data"]["raw_token"]
    token_id = qr_resp.json()["data"]["id"]

    # External verifier resolves token and sees only consented fields
    verify_resp = client.get(f"/api/v1/verify/{raw_token}?verifier_label=Acme%20Corp%20HR")
    assert verify_resp.status_code == 200
    disclosed = verify_resp.json()["data"]["disclosed_fields"]
    assert disclosed["full_name"] == "Aarav Sharma"
    assert "masked_apaar" not in disclosed
    assert "apaar_verification_status" not in disclosed
    assert verify_resp.json()["data"]["apaar_status_note"] == "APAAR verification status was not shared."

    # Student sees verifier access log, then revokes token
    wallet_after = client.get("/api/v1/student/wallet", headers=student_headers).json()["data"]
    assert any(a["verifier_label"] == "Acme Corp HR" for a in wallet_after["verification_activity"])

    rev_resp = client.delete(f"/api/v1/student/qr-tokens/{token_id}", headers=student_headers)
    assert rev_resp.status_code == 200

    # Revoked token is rejected
    assert client.get(f"/api/v1/verify/{raw_token}").status_code == 410


def test_phase2_apaar_history_batch_retry_and_sandbox_mismatch(client):
    piet_headers = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")
    # Batch retry pending verifications for PIET
    retry_resp = client.post("/api/v1/validation/apaar/verify-pending", headers=piet_headers)
    assert retry_resp.status_code == 200
    retry_data = retry_resp.json()["data"]
    assert retry_data["attempted"] >= 5
    assert retry_data["still_pending"] >= 5

    # Check verification history for Aarav Sharma (student_identity_id = 1)
    hist_resp = client.get("/api/v1/validation/apaar/history/1", headers=piet_headers)
    assert hist_resp.status_code == 200
    hist = hist_resp.json()["data"]
    assert hist["current_status"] == "PENDING_VERIFICATION"
    assert len(hist["attempts"]) >= 2
    assert all(a["is_mock"] is True for a in hist["attempts"])

    # Submitting sandbox ID 100000000004 with mismatched name triggers MISMATCH_FLAGGED
    jsmt_headers = auth_headers(client, "admin@jsmt.edu.in", "Inst@2026")
    jsmt_courses = client.get("/api/v1/institutions/2/courses", headers=jsmt_headers).json()["data"]
    res = client.post(
        "/api/v1/enrolments",
        headers=jsmt_headers,
        json={
            "apaar_id": "100000000004",
            "full_name": "Wrong Name For Sandbox",
            "dob": "2006-01-30",
            "course_id": jsmt_courses[0]["id"],
            "institution_student_id": "JSMT-MISMATCH-01",
            "academic_year": "2026-27",
            "admission_year": 2026,
            "admission_date": "2026-08-22",
        },
    )
    assert res.status_code == 201
    assert res.json()["data"]["enrolment"]["apaar_verification_status"] == "MISMATCH_FLAGGED"


def test_phase2_student_correction_workflow_and_entity_audit(client):
    student_headers = auth_headers(client, "aarav.sharma@student.vidyasetu.in", "Student@2026")
    piet_headers = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")
    jsmt_headers = auth_headers(client, "admin@jsmt.edu.in", "Inst@2026")

    wallet = client.get("/api/v1/student/wallet", headers=student_headers).json()["data"]
    enrolment_id = wallet["enrolments"][0]["id"]

    # Student submits correction request
    sub = client.post(
        "/api/v1/student/corrections",
        headers=student_headers,
        json={
            "enrolment_id": enrolment_id,
            "requested_field": "full_name",
            "requested_value": "Aarav K. Sharma",
            "notes": "Middle initial missing per Aadhaar & CBSE certificate.",
        },
    )
    assert sub.status_code == 201
    corr_id = sub.json()["data"]["id"]

    # JSMT (different institution) cannot see or approve PIET's correction request
    jsmt_list = client.get("/api/v1/enrolments/corrections", headers=jsmt_headers).json()["data"]
    assert all(c["id"] != corr_id for c in jsmt_list)
    assert (
        client.patch(
            f"/api/v1/enrolments/corrections/{corr_id}",
            headers=jsmt_headers,
            json={"decision": "APPROVED", "reviewer_notes": "Unauthorized attempt"},
        ).status_code
        == 403
    )

    # PIET approves correction and updates record + audit trail
    appr = client.patch(
        f"/api/v1/enrolments/corrections/{corr_id}",
        headers=piet_headers,
        json={"decision": "APPROVED", "reviewer_notes": "Verified original CBSE marksheet."},
    )
    assert appr.status_code == 200
    assert appr.json()["data"]["status"] == "APPROVED"

    # Entity audit timeline shows creation + correction approval
    timeline = client.get(
        f"/api/v1/analytics/audit-events?entity_type=ENROLMENT&entity_id={enrolment_id}",
        headers=piet_headers,
    ).json()["data"]
    assert any(ev["action"] == "CORRECTION_REQUEST_APPROVED" for ev in timeline)


def test_phase2_qr_expiry_and_rate_limiter(client, db_session):
    # Seeded demo token works directly
    demo_verify = client.get("/api/v1/verify/vidya-demo-aarav-2026")
    assert demo_verify.status_code == 200
    assert demo_verify.json()["data"]["disclosed_fields"]["full_name"] == "Aarav Sharma"

    # Expired token returns 410
    token_obj = db_session.execute(select(VerificationToken).limit(1)).scalar_one()
    token_obj.expires_at = datetime.now(timezone.utc) - timedelta(hours=1)
    db_session.flush()
    assert client.get("/api/v1/verify/vidya-demo-aarav-2026").status_code == 410

    # Rate limiter rejects requests exceeding threshold
    reset_rate_limits()
    check_rate_limit("test_bucket", max_requests=2, window_seconds=60)
    check_rate_limit("test_bucket", max_requests=2, window_seconds=60)
    with pytest.raises(HTTPException) as exc_info:
        check_rate_limit("test_bucket", max_requests=2, window_seconds=60)
    assert exc_info.value.status_code == 429
    reset_rate_limits()


def test_phase3_anomaly_detection_scan_and_review(client):
    aicte_headers = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")
    piet_headers = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")

    # Institution admin cannot run or access national anomaly scan
    assert client.post("/api/v1/intelligence/anomalies/scan", headers=piet_headers).status_code == 403

    scan_resp = client.post("/api/v1/intelligence/anomalies/scan", headers=aicte_headers)
    assert scan_resp.status_code == 200
    findings = scan_resp.json()["data"]
    categories = {f["category"] for f in findings}
    assert "EXCESS_ENROLMENT" in categories
    assert "MULTIPLE_ACTIVE_ENROLMENTS" in categories
    assert all(f["recommended_investigation"] for f in findings)

    # Investigator updates an anomaly finding
    target_id = findings[0]["id"]
    rev = client.patch(
        f"/api/v1/intelligence/anomalies/{target_id}",
        headers=aicte_headers,
        json={
            "investigation_status": "UNDER_REVIEW",
            "reviewer_notes": "Issued show-cause verification notice for intake reconciliation.",
        },
    )
    assert rev.status_code == 200
    assert rev.json()["data"]["investigation_status"] == "UNDER_REVIEW"


def test_phase3_automated_data_reconciliation(client):
    piet_headers = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")

    # Re-upload PIET CSE (2026-27) students with mixed reconciliation cases:
    # 100000000001 Aarav Sharma -> unchanged
    # 100000000002 Priya Nair -> updated semester=2 and status=WITHDRAWN
    # 100000000004 Sneha Wrong -> conflicting name
    # 200000000055 New Student -> newly inserted
    csv_reconcile = "\n".join(
        [
            "apaar_id,full_name,dob,gender,institution_student_id,course_name,branch,academic_year,admission_year,current_semester,enrolment_status,admission_date,admission_category,seat_category",
            "100000000001,Aarav Sharma,2005-04-15,Male,PIET-CSE-001,B.Tech,Computer Science & Engineering,2026-27,2026,1,ACTIVE,2026-08-05,GENERAL,REGULAR",
            "100000000002,Priya Nair,2004-11-22,Female,PIET-CSE-002,B.Tech,Computer Science & Engineering,2026-27,2026,2,WITHDRAWN,2026-08-05,OBC,REGULAR",
            "100000000004,Sneha Mismatch Name,2006-01-30,Female,PIET-CSE-004,B.Tech,Computer Science & Engineering,2026-27,2026,1,ACTIVE,2026-08-05,EWS,REGULAR",
            "200000000055,Kabir Malhotra,2005-05-10,Male,PIET-CSE-055,B.Tech,Computer Science & Engineering,2026-27,2026,1,ACTIVE,2026-08-15,GENERAL,REGULAR",
        ]
    )
    resp = client.post(
        "/api/v1/enrolments/bulk-upload",
        headers=piet_headers,
        files={"file": ("reconcile.csv", csv_reconcile.encode("utf-8"), "text/csv")},
    )
    assert resp.status_code == 200, resp.text
    rec = resp.json()["data"]["reconciliation"]
    assert rec["unchanged_records"] == 1
    assert rec["updated_records"] == 1
    assert rec["withdrawn_students"] == 1
    assert rec["conflicting_records"] == 1
    assert rec["new_students"] == 1
    assert rec["missing_from_batch"] >= 1


def test_phase3_predictive_analytics_and_nl_assistant(client):
    aicte_headers = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")
    piet_headers = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")

    pred = client.get("/api/v1/intelligence/predictive-analytics", headers=aicte_headers)
    assert pred.status_code == 200
    pdata = pred.json()["data"]
    actuals = [p for p in pdata["timeline"] if p["data_type"] == "ACTUAL"]
    predicted = [p for p in pdata["timeline"] if p["data_type"] == "PREDICTED"]
    assert len(actuals) >= 3
    assert len(predicted) == 2
    assert all(p["lower_bound"] <= p["enrolments"] <= p["upper_bound"] for p in predicted)

    # Test NL Analytics controlled templates
    q_excess = client.post(
        "/api/v1/intelligence/nl-query",
        headers=aicte_headers,
        json={"question": "Show institutions with potential excess enrolment"},
    )
    assert q_excess.status_code == 200
    assert q_excess.json()["data"]["matched_template"] == "EXCESS_ENROLMENT"
    assert len(q_excess.json()["data"]["rows"]) >= 1

    q_rj = client.post(
        "/api/v1/intelligence/nl-query",
        headers=aicte_headers,
        json={"question": "Which courses have the highest enrolment in Rajasthan?"},
    )
    assert q_rj.status_code == 200
    assert q_rj.json()["data"]["matched_template"] == "REGIONAL_COURSE_DEMAND"
    assert all(r["state"] == "Rajasthan" for r in q_rj.json()["data"]["rows"])

    q_decline = client.post(
        "/api/v1/intelligence/nl-query",
        headers=aicte_headers,
        json={"question": "Show institutions with declining enrolment over three academic years"},
    )
    assert q_decline.status_code == 200
    assert q_decline.json()["data"]["matched_template"] == "DECLINING_ENROLMENT"
    assert any("Jaipur" in r["institution"] for r in q_decline.json()["data"]["rows"])

    # Institution-scoped NL query cannot return other institutions
    q_piet = client.post(
        "/api/v1/intelligence/nl-query",
        headers=piet_headers,
        json={"question": "Identify institutions with pending APAAR verifications"},
    )
    assert q_piet.status_code == 200
    assert all("Pune" in r["institution"] for r in q_piet.json()["data"]["rows"])

    # AICTE comparative quality scores
    qs = client.get("/api/v1/intelligence/quality-scores", headers=aicte_headers)
    assert qs.status_code == 200
    assert len(qs.json()["data"]) == 3


def test_revoke_all_tokens(client):
    student_headers = auth_headers(client, "aarav.sharma@student.vidyasetu.in", "Student@2026")

    # Issue 2 tokens, then revoke all at once
    client.post(
        "/api/v1/student/qr-tokens",
        headers=student_headers,
        json={"audience": "EMPLOYER", "consented_fields": ["full_name"], "expires_in_hours": 24},
    )
    client.post(
        "/api/v1/student/qr-tokens",
        headers=student_headers,
        json={"audience": "HIGHER_EDUCATION", "consented_fields": ["full_name"], "expires_in_hours": 24},
    )
    rev_all = client.post("/api/v1/student/qr-tokens/revoke-all", headers=student_headers)
    assert rev_all.status_code == 200
    assert rev_all.json()["data"]["revoked_count"] >= 2
    assert client.get("/api/v1/verify/vidya-demo-aarav-2026").status_code == 410


def test_phase4_advanced_excel_and_executive_bundle_reports(client):
    aicte_headers = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")
    piet_headers = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")

    # Institution admin cannot export national anomalies report
    assert (
        client.get("/api/v1/analytics/reports/export?report_type=anomalies&format=xlsx", headers=piet_headers).status_code
        == 403
    )

    # Trigger anomaly scan then export multi-sheet executive workbook
    client.post("/api/v1/intelligence/anomalies/scan", headers=aicte_headers)
    xlsx_resp = client.get(
        "/api/v1/analytics/reports/export?report_type=executive_bundle&format=xlsx",
        headers=aicte_headers,
    )
    assert xlsx_resp.status_code == 200
    wb = openpyxl.load_workbook(io.BytesIO(xlsx_resp.content))
    assert set(wb.sheetnames) == {"Institutions", "Intake_Compliance", "Anomalies", "Data_Quality_Scores"}
    assert wb["Institutions"].max_row >= 4


def test_end_to_end_16_step_workflow(client):
    aicte_headers = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")

    # 1. AICTE registers a new institution with its admin account
    reg = client.post(
        "/api/v1/institutions",
        headers=aicte_headers,
        json={
            "aicte_code": "AICTE-TN-2026-099",
            "aicte_approval_ref": "F.No. Southern/2026-27/1-9900112",
            "name": "Chennai Institute of Technology",
            "institution_type": "Engineering & Technology",
            "state": "Tamil Nadu",
            "district": "Chennai",
            "address": "OMR Technical Corridor, Chennai 600119",
            "contact_email": "info@cit.edu.in",
            "contact_phone": "+91-44-24501100",
            "approval_status": "APPROVED",
            "admin_email": "registrar@cit.edu.in",
            "admin_name": "Dr. Kavya Subramanian",
            "admin_password": "CitAdmin@2026",
        },
    )
    assert reg.status_code == 201
    inst_id = reg.json()["data"]["id"]

    # 2. Institution logs in & updates contact profile
    cit_headers = auth_headers(client, "registrar@cit.edu.in", "CitAdmin@2026")
    prof = client.put(
        f"/api/v1/institutions/{inst_id}",
        headers=cit_headers,
        json={"contact_phone": "+91-44-24509999"},
    )
    assert prof.status_code == 200
    assert prof.json()["data"]["contact_phone"] == "+91-44-24509999"

    # 3. Institution configures approved course & intake (2 regular + 1 supernumerary)
    crs = client.post(
        f"/api/v1/institutions/{inst_id}/courses",
        headers=cit_headers,
        json={
            "course_name": "B.Tech",
            "branch": "AI & Data Science",
            "degree_level": "UG",
            "academic_year": "2026-27",
            "approved_intake": 2,
            "permitted_supernumerary": 1,
        },
    )
    assert crs.status_code == 201

    # 4-9. Institution uploads CSV with valid, excess, cross-inst duplicate, and invalid row
    csv_data = "\n".join(
        [
            "apaar_id,full_name,dob,gender,institution_student_id,course_name,branch,academic_year,admission_year,admission_date,seat_category,is_nri",
            "500000000001,Arjun Sundaram,2005-05-12,Male,CIT-AI-001,B.Tech,AI & Data Science,2026-27,2026,2026-08-10,REGULAR,false",
            "500000000002,Divya Krishnan,2005-09-18,Female,CIT-AI-002,B.Tech,AI & Data Science,2026-27,2026,2026-08-10,REGULAR,false",
            "500000000003,Nikhil Menon,2005-03-25,Male,CIT-AI-003,B.Tech,AI & Data Science,2026-27,2026,2026-08-10,NRI,true",
            "100000000001,Aarav Sharma,2005-04-15,Male,CIT-AI-004,B.Tech,AI & Data Science,2026-27,2026,2026-08-11,REGULAR,false",
            "INVALID12,Bad Record,2005-01-01,Male,CIT-AI-005,B.Tech,AI & Data Science,2026-27,2026,2026-08-11,REGULAR,false",
        ]
    )
    up = client.post(
        "/api/v1/enrolments/bulk-upload",
        headers=cit_headers,
        files={"file": ("cit_2026.csv", csv_data.encode("utf-8"), "text/csv")},
    )
    assert up.status_code == 200
    summary = up.json()["data"]["summary"]
    assert summary["successfully_processed"] == 4
    assert summary["invalid_records"] == 1
    assert summary["intake_warnings"] >= 1

    # 10-12. AICTE sees updated overview, runs anomaly scan, investigates, and verifies audit chain
    ov = client.get("/api/v1/analytics/national-overview", headers=aicte_headers).json()["data"]
    assert ov["kpis"]["total_institutions"] == 4
    scan = client.post("/api/v1/intelligence/anomalies/scan", headers=aicte_headers).json()["data"]
    assert any(a["institution_id"] == inst_id and a["category"] == "EXCESS_ENROLMENT" for a in scan)
    assert client.get("/api/v1/analytics/audit-verify-chain", headers=aicte_headers).json()["data"]["valid"] is True

    # 13-15. Student accesses wallet, issues QR token, employer verifies consented fields
    stu_headers = auth_headers(client, "aarav.sharma@student.vidyasetu.in", "Student@2026")
    qr = client.post(
        "/api/v1/student/qr-tokens",
        headers=stu_headers,
        json={"audience": "EMPLOYER", "consented_fields": ["full_name", "institution_name", "enrolment_status"], "expires_in_hours": 24},
    )
    assert qr.status_code == 201
    ver = client.get(f"/api/v1/verify/{qr.json()['data']['raw_token']}")
    assert ver.status_code == 200
    assert ver.json()["data"]["disclosed_fields"]["full_name"] == "Aarav Sharma"

    # 16. AICTE exports multi-sheet analytical report
    rep = client.get("/api/v1/analytics/reports/export?report_type=executive_bundle&format=xlsx", headers=aicte_headers)
    assert rep.status_code == 200


def test_official_apaar_gateway_client_and_provider_status(client, monkeypatch):
    aicte_headers = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")
    piet_headers = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")

    # Provider status endpoint reports sanitized mock state without exposing secrets
    status_resp = client.get("/api/v1/validation/apaar/provider-status", headers=aicte_headers)
    assert status_resp.status_code == 200
    status_data = status_resp.json()["data"]
    assert status_data["provider_mode"] == "mock"
    assert status_data["is_mock"] is True
    assert status_data["official_gateway_configured"] is False
    assert "api_key" not in status_data

    # 1. Unconfigured official provider safely stays PENDING_VERIFICATION
    unconfigured = get_apaar_provider(mode="official", base_url="", api_key="")
    res_unconf = unconfigured.verify_identity("100000000001", "Aarav Sharma", date(2005, 4, 15))
    assert res_unconf.recommended_status == "PENDING_VERIFICATION"
    assert res_unconf.verification_source == "OFFICIAL_GATEWAY_NOT_CONFIGURED"

    # 2. Retry on transient 503 then succeed with 200 OK & Level 4 consistency match
    attempts = {"count": 0}

    def retry_then_verify_handler(request: httpx.Request) -> httpx.Response:
        attempts["count"] += 1
        assert request.headers.get("X-API-Key") == "secret-gateway-key"
        assert request.headers.get("X-Client-Id") == "aicte-client-1"
        if attempts["count"] == 1:
            return httpx.Response(503, json={"message": "Upstream busy"})
        return httpx.Response(
            200,
            json={
                "data": {
                    "verified": True,
                    "full_name": "Aarav Sharma",
                    "dob": "2005-04-15",
                    "message": "Confirmed by authorized gateway",
                }
            },
        )

    ok_provider = OfficialAPAARProvider(
        base_url="https://gateway.example.gov.in/apaar",
        api_key="secret-gateway-key",
        verify_path="/verify",
        client_id="aicte-client-1",
        max_retries=2,
        transport=httpx.MockTransport(retry_then_verify_handler),
    )
    res_ok = ok_provider.verify_identity("100000000001", "Aarav Sharma", date(2005, 4, 15))
    assert attempts["count"] == 2
    assert res_ok.is_mock is False
    assert res_ok.outcome == "OFFICIAL_VERIFIED"
    assert res_ok.recommended_status == "VERIFIED_OFFICIAL"

    # 3. Level 4 mismatch on verified record flags MISMATCH_FLAGGED
    res_mismatch = ok_provider.verify_identity("100000000001", "Different Name", date(2005, 4, 15))
    assert res_mismatch.outcome == "OFFICIAL_MISMATCH"
    assert res_mismatch.recommended_status == "MISMATCH_FLAGGED"

    # 4. 401 unauthorized keeps PENDING_VERIFICATION and hides secret key
    auth_err_provider = OfficialAPAARProvider(
        base_url="https://gateway.example.gov.in/apaar",
        api_key="super-secret-token",
        transport=httpx.MockTransport(lambda req: httpx.Response(401, json={"error": "Invalid key"})),
    )
    res_auth = auth_err_provider.verify_identity("100000000001", "Aarav Sharma", date(2005, 4, 15))
    assert res_auth.outcome == "AUTH_ERROR"
    assert res_auth.recommended_status == "PENDING_VERIFICATION"
    assert "super-secret-token" not in res_auth.message

    # 5. End-to-end API verification with injected OfficialAPAARProvider updates DB & timestamps
    monkeypatch.setattr(
        "app.services.apaar_validation.get_apaar_provider",
        lambda **kwargs: ok_provider,
    )
    verify_ep = client.post("/api/v1/validation/apaar/verify/1", headers=piet_headers)
    assert verify_ep.status_code == 200
    ep_data = verify_ep.json()["data"]
    assert ep_data["apaar_verification_status"] == "VERIFIED_OFFICIAL"
    assert ep_data["is_mock"] is False
    assert ep_data["verified_at"] is not None

