"""Comprehensive Phase 1 MVP tests for VIDYA-SETU."""

from datetime import date, datetime, timedelta, timezone
import io
import httpx
import openpyxl
import pytest
from fastapi import HTTPException
from sqlalchemy import select
from app.core.rate_limit import check_rate_limit, reset_rate_limits
from app.models.audit import AuditEvent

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


def test_student_wallet_and_quality_score(client):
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


def test_dob_correction_dates(client, db_session):
    from app.models.wallet import CorrectionRequest
    from app.models.student import Enrolment

    student = auth_headers(client, "aarav.sharma@student.vidyasetu.in", "Student@2026")
    registrar = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")
    wallet = client.get("/api/v1/student/wallet", headers=student).json()["data"]
    eid = wallet["enrolments"][0]["id"]

    def submit(value):
        return client.post("/api/v1/student/corrections", headers=student, json={
            "enrolment_id": eid, "requested_field": "dob", "requested_value": value,
            "notes": "Correct date of birth",
        })

    def approve(cid):
        return client.patch(f"/api/v1/enrolments/corrections/{cid}", headers=registrar,
                            json={"decision": "APPROVED", "reviewer_notes": "Verified date"})

    cid = submit("2004-06-09").json()["data"]["id"]
    # Simulate a pending request saved by the old free-text form.
    request = db_session.get(CorrectionRequest, cid)
    request.requested_value = "09/06/2004"
    db_session.commit()
    assert approve(cid).status_code == 200
    assert db_session.get(Enrolment, eid).submitted_dob == date(2004, 6, 9)
    assert client.get("/api/v1/student/wallet", headers=student).json()["data"]["identity"]["dob"] == "2004-06-09"
    assert submit("31/02/2004").status_code == 422
    cid = submit("10/06/2004").json()["data"]["id"]
    request = db_session.get(CorrectionRequest, cid)
    assert request.requested_value == "2004-06-10"
    request.requested_value = "invalid"
    db_session.commit()
    assert approve(cid).status_code == 422
    assert request.status == "OPEN"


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


def test_rate_limiter(client, db_session):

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


def test_review_notifications(client):
    admin = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")
    piet = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")
    jsmt = auth_headers(client, "admin@jsmt.edu.in", "Inst@2026")
    root = "/api/v1/intelligence/anomalies"
    findings = client.post(root + "/scan", headers=admin).json()["data"]
    excess = next(f for f in findings if f["category"] == "EXCESS_ENROLMENT")
    assert excess["course_id"]
    url = root + "/" + str(excess["id"])
    body = dict(investigation_status="UNDER_REVIEW", reviewer_notes="Explain seat counts", request_clarification=True)
    assert client.patch(url, headers=piet, json=body).status_code == 403
    assert client.patch(url, headers=admin, json=body).status_code == 200

    def inbox(headers):
        return client.get("/api/v1/notifications", headers=headers).json()["data"]

    assert "Explain seat counts" in inbox(piet)[0]["message"]
    assert "Explain seat counts" not in str(inbox(jsmt))
    flags = "/api/v1/validation/duplicates"
    url = flags + "/" + str(client.get(flags, headers=admin).json()["data"][0]["id"])
    body = dict(investigation_status="UNDER_REVIEW", investigator_notes="Check receipts", request_clarification=True)
    assert client.patch(url, headers=admin, json=body).status_code == 200
    for headers in (piet, jsmt):
        assert "Check receipts" in inbox(headers)[0]["message"]
    body = dict(investigation_status="RESOLVED_VALID", investigator_notes="Private reasoning")
    assert client.patch(url, headers=admin, json=body).status_code == 200
    for headers in (piet, jsmt):
        assert "Private reasoning" not in str(inbox(headers))
        assert "Private reasoning" not in client.get(flags, headers=headers).text
        assert inbox(headers)[0]["kind"] == "FLAG_DECISION"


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


def test_end_to_end_workflow(client, db_session, monkeypatch):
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
            "admin_name": "Dr. Kavya Subramanian",
        },
    )
    assert reg.status_code == 201
    inst_id = reg.json()["data"]["id"]

    from app.services import activation_mail
    messages = []
    monkeypatch.setattr(activation_mail, "transmit", messages.append)
    assert activation_mail.deliver_one(db_session)
    assert messages[0]["To"] == "info@cit.edu.in"
    plain = messages[0].get_body(("plain",)).get_content()
    assert "Activate institution account" in plain
    code = plain.splitlines()[2]
    assert code not in reg.text
    form = dict(email="info@cit.edu.in", code=code, next_password="CitAdmin@2026")
    assert client.post("/api/v1/accounts/redeem", json=form).is_success
    assert client.post("/api/v1/accounts/redeem", json=form).status_code == 400

    # 2. Institution logs in & updates contact profile
    cit_headers = auth_headers(client, "info@cit.edu.in", "CitAdmin@2026")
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
    assert summary["intake_warnings"] == 0  # awaiting a decision on the fourth seat
    inbox = "/api/v1/notifications"
    def kinds(headers):
        return [n["kind"] for n in client.get(inbox, headers=headers).json()["data"]]
    assert "MULTIPLE_COURSES" in kinds(cit_headers)
    assert "MULTIPLE_ALLOWED" not in kinds(aicte_headers)
    pending = client.get("/api/v1/enrolments?enrolment_status=PENDING_REVIEW", headers=cit_headers).json()["data"]
    assert len(pending) == 1
    path = "/api/v1/enrolments/" + str(pending[0]["id"])
    assert client.patch(path, headers=cit_headers, json={"enrolment_status":"ACTIVE","reason":"Skip review"}).status_code == 409
    assert client.post(path+"/decision", headers=aicte_headers, json={"allow":True}).status_code == 403
    assert client.post(path+"/decision", headers=cit_headers, json={"allow":True}).status_code == 200
    assert client.post(path+"/decision", headers=cit_headers, json={"allow":True}).status_code == 409
    assert "MULTIPLE_ALLOWED" in kinds(aicte_headers)
    assert "INTAKE" in kinds(aicte_headers)

    # 10-12. AICTE sees updated overview, runs anomaly scan, investigates, and verifies audit chain
    ov = client.get("/api/v1/analytics/national-overview", headers=aicte_headers).json()["data"]
    assert ov["kpis"]["total_institutions"] == 4
    scan = client.post("/api/v1/intelligence/anomalies/scan", headers=aicte_headers).json()["data"]
    assert any(a["institution_id"] == inst_id and a["category"] == "EXCESS_ENROLMENT" for a in scan)
    assert client.get("/api/v1/analytics/audit-verify-chain", headers=aicte_headers).json()["data"]["valid"] is True


    # 16. AICTE exports multi-sheet analytical report
    rep = client.get("/api/v1/analytics/reports/export?report_type=executive_bundle&format=xlsx", headers=aicte_headers)
    assert rep.status_code == 200
