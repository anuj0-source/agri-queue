from datetime import date
from types import SimpleNamespace
from tests.conftest import auth_headers
from app.services.admissions import study_year


def test_annual_progress():
    record = SimpleNamespace(admission_date=date(2025, 8, 3), enrolment_status="ACTIVE")
    assert study_year(record, date(2026, 8, 2)) == 1
    assert study_year(record, date(2026, 8, 3)) == 2


def test_institution_flag_referral(client, db_session):
    from app.models.institution import Institution

    db_session.query(Institution).filter_by(contact_email="dean@bias.edu.in").one().approval_status = "APPROVED"
    db_session.commit()
    inst = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")
    unrelated = auth_headers(client, "dean@bias.edu.in", "Inst@2026")
    admin = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")
    flags = "/api/v1/validation/duplicates"
    flag = client.get(flags, headers=inst).json()["data"][0]
    url = f"{flags}/{flag['id']}/refer"
    assert client.post(url, headers=unrelated).status_code == 404
    assert client.post(url, headers=admin).status_code == 403
    for _ in range(2):
        assert client.post(url, headers=inst).status_code == 200
    assert client.get(flags, headers=inst).json()["data"][0]["referred"]
    assert client.get(flags, headers=admin).json()["data"][0]["investigation_status"] == "OPEN"
    inbox = client.get("/api/v1/notifications", headers=admin).json()["data"]
    assert sum(n["kind"] == "REFERRAL" for n in inbox) == 1


def test_admission_roles_history_and_removal(client):
    admin = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")
    inst = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")
    other = auth_headers(client, "admin@jsmt.edu.in", "Inst@2026")
    student = auth_headers(client, "aarav.sharma@student.vidyasetu.in", "Student@2026")
    root = "/api/v1"
    enrol = root + "/enrolments"
    course = root + "/institutions/1/courses"
    body = dict(course_name="B.Tech", branch="Robotics", academic_year="2026-27", approved_intake=1)
    assert client.post(course, headers=admin, json=body).status_code == 403
    cid = client.post(course, headers=inst, json=body).json()["data"]["id"]
    record = dict(apaar_id="100000000001", full_name="Aarav Sharma", dob="2005-04-15",
                  course_id=cid, institution_student_id="ROB-01", admission_year=2026,
                  admission_date="2026-08-15", academic_year="2026-27")
    assert client.post(enrol, headers=admin, json=record).status_code == 403
    assert client.post(enrol + "/bulk-upload", headers=admin, files={"file": ("a.csv", b"a")}).status_code == 403
    row = client.post(enrol, headers=inst, json=record).json()["data"]["enrolment"]
    assert row["enrolment_status"] == "PENDING_REVIEW"
    url = enrol + "/" + str(row["id"])
    assert client.post(url+"/decision", headers=other, json={"allow":True}).status_code == 409
    assert client.post(url+"/decision", headers=inst, json={"allow":False}).status_code == 200
    assert not any(n["kind"] == "MULTIPLE_ALLOWED" for n in client.get(root+"/notifications", headers=admin).json()["data"])
    timeline = root + "/students/" + str(row["student_identity_id"]) + "/timeline"
    assert client.get(timeline, headers=other).status_code == 404
    history = client.get(timeline, headers=student).json()["data"]
    assert len(history) == 2
    active = next(e for e in history if e["status"] == "ACTIVE")
    path = enrol + "/" + str(active["id"])
    patch = {"current_semester": 3, "reason": "Advanced this term"}
    assert client.patch(path, headers=inst, json=patch).status_code == 200
    patch = {"enrolment_status": "REMOVED", "reason": "Student transferred"}
    assert client.patch(path, headers=other, json=patch).status_code == 403
    assert client.patch(path, headers=inst, json=patch).status_code == 200
    removed = next(e for e in client.get(timeline, headers=admin).json()["data"] if e["id"] == active["id"])
    assert removed["status"] == "REMOVED" and removed["semester"] == 3
    assert len(removed["events"]) >= 3
    notices = client.get(root + "/notifications", headers=admin).json()["data"]
    assert notices[0]["kind"] == "STUDENT_REMOVED"
    client.post(root + "/notifications/read/" + str(notices[0]["id"]), headers=admin)
    assert client.get(root + "/notifications", headers=admin).json()["data"][0]["seen"]
    assert client.get(root + "/verify/vidya-demo-aarav-2026").status_code == 404
    assert client.get(root + "/documents", headers=student).status_code == 404


def test_suspension_and_archive(client):
    admin = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")
    inst = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")
    url = "/api/v1/institutions/1/status"
    for status, expected in [("SUSPENDED", 403), ("APPROVED", 200), ("REMOVED", 403)]:
        assert client.patch(url, headers=admin, json={"approval_status":status,"reason":"Review"}).status_code == 200
        assert client.get("/api/v1/enrolments", headers=inst).status_code == expected
        assert client.post("/api/v1/auth/login", json={"email":"registrar@piet.edu.in","password":"Inst@2026"}).status_code == expected
    rows = client.get("/api/v1/enrolments?institution_id=1", headers=admin).json()["data"]
    assert not any(e["enrolment_status"] == "ACTIVE" for e in rows)
    assert client.patch(url, headers=admin, json={"approval_status":"APPROVED","reason":"Restore"}).status_code == 409
