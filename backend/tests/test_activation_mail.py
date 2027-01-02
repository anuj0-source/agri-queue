import csv
import io
from sqlalchemy import select

from app.core.config import get_settings
from app.models.workflows import ActivationMail
from app.services import activation_mail as mail
from tests.test_workflows import base, institution, other

path = base + "/enrolments"


def admission():
    return dict(apaar_id="300000000777", full_name="Test Student", dob="2005-04-15",
                course_id=1, institution_student_id="NEW-777", academic_year="2026-27",
                admission_year=2026, admission_date="2026-08-01", email="New@campus.edu.in")


def test_activation_delivery(client, db_session, monkeypatch):
    settings = get_settings()
    for key, value in dict(SMTP_FROM="sender@campus.edu.in", SMTP_HOST="mail.example.com",
                           SMTP_USERNAME="sender", SMTP_PASSWORD="test", SMTP_SSL=False).items():
        monkeypatch.setattr(settings, key, value)
    messages = []

    class Relay:
        def __init__(self, *args, **kwargs):
            self.secure = False

        def __enter__(self):
            return self

        def __exit__(self, *args):
            pass

        def starttls(self, context):
            self.secure = True

        def login(self, username, password):
            assert self.secure and username == "sender" and password == "test"

        def send_message(self, message):
            messages.append(message)

    monkeypatch.setattr(mail.smtplib, "SMTP", Relay)
    headers = institution(client)
    row = admission()
    result = client.post(path, headers=headers, json=row)
    assert result.status_code == 201, result.text
    assert result.json()["data"]["activation_email"] == "queued"
    assert client.post(path, headers=headers, json=row).status_code == 409
    assert mail.deliver_one(db_session)
    assert not mail.deliver_one(db_session)
    assert len(messages) == 1 and messages[0]["To"] == row["email"].lower()
    plain = messages[0].get_body(("plain",)).get_content()
    code = plain.splitlines()[2]
    assert code in messages[0].get_body(("html",)).get_content()
    assert code not in result.text and row["apaar_id"] not in plain
    url = base + "/accounts/redeem"
    form = dict(email="wrong@campus.edu.in", code=code, next_password="Password@987")
    assert client.post(url, json=form).status_code == 400
    form["email"] = row["email"]
    assert client.post(url, json=form).status_code == 200
    assert client.post(url, json=form).status_code == 400
    row.update(course_id=3, email="different@campus.edu.in")
    result = client.post(path, headers=other(client), json=row)
    assert result.json()["data"]["activation_email"] == "existing"
    assert not mail.deliver_one(db_session)


def test_bulk_invitations(client, db_session, monkeypatch):
    monkeypatch.setattr(get_settings(), "SMTP_HOST", "")
    headers = institution(client)
    template = client.get(path+"/template", headers=headers).text
    sample = next(csv.DictReader(io.StringIO(template)))
    assert "email" in sample
    output = io.StringIO()
    writer = csv.DictWriter(output, fieldnames=sample.keys())
    writer.writeheader()
    for i, address in enumerate(["one@example.com", "bad", "ONE@example.com", "", "two@example.com"]):
        writer.writerow(dict(sample, email=address, apaar_id=str(300000000800+i),
                             institution_student_id=f"NEW-{i}"))
    response = client.post(path+"/bulk-upload", headers=headers,
                           files={"file": ("admissions.csv", output.getvalue(), "text/csv")})
    data = response.json()["data"]
    assert data["summary"]["activation_emails"] == dict(queued=0, awaiting_setup=2, manual=1, existing=0)
    assert data["summary"]["invalid_records"] == 2
    assert len(db_session.scalars(select(ActivationMail)).all()) == 2


def test_activation_retries_and_manual_override(client, db_session, monkeypatch):
    headers = institution(client)
    row = admission()
    sent = []
    def fail(address, code):
        sent.append(code)
        raise OSError("offline")
    monkeypatch.setattr(mail, "send_activation", fail)
    assert client.post(path, headers=headers, json=row).status_code == 201
    for i in range(3):
        job = db_session.scalar(select(ActivationMail))
        job.due = 0
        db_session.commit()
        assert mail.deliver_one(db_session)
    assert len(set(sent)) == 1
    assert not mail.deliver_one(db_session)
    assert client.get(base+"/notifications",headers=headers).json()["data"][0]["kind"] == "ACTIVATION_FAILED"
    row.update(email="second@example.com", apaar_id="300000000778", institution_student_id="NEW-778")
    eid = client.post(path, headers=headers, json=row).json()["data"]["enrolment"]["id"]
    assert client.post(base+"/accounts/issue", headers=headers, json={"enrolment_id":eid}).is_success
    assert not mail.deliver_one(db_session)


def test_student_activation_requires_added_email_then_sends(client, db_session, monkeypatch):
    headers = institution(client)
    delivered = []
    monkeypatch.setattr(mail, "send_activation", lambda addr, code: delivered.append((addr, code)))
    row = admission()
    row.pop("email")
    eid = client.post(path, headers=headers, json=row).json()["data"]["enrolment"]["id"]
    inv_url = f"{base}/accounts/invitations/{eid}"

    snap = client.get(inv_url, headers=headers).json()["data"]
    assert snap["has_email"] is False and snap["email"] == "" and snap["eligible"] is True

    # Sending before adding email must prompt to add email first (422).
    missing = client.post(inv_url, headers=headers, json={})
    assert missing.status_code == 422
    assert "Add email first" in missing.text

    # Add student email first via PATCH, then send code to that added email via POST {}.
    saved = client.patch(inv_url, headers=headers, json={"email": "Added.Student@campus.edu.in"})
    assert saved.status_code == 200
    assert saved.json()["data"]["has_email"] is True
    assert saved.json()["data"]["email"] == "added.student@campus.edu.in"

    queued = client.post(inv_url, headers=headers, json={})
    assert queued.status_code == 200
    assert client.get(inv_url, headers=headers).json()["data"]["status"] == "Queued"
    assert mail.deliver_one(db_session)
    assert delivered[-1][0] == "added.student@campus.edu.in"
    assert client.get(inv_url, headers=headers).json()["data"]["status"] == "Sent"


def test_institution_invitation(client, db_session, monkeypatch):
    from tests.test_workflows import admin
    headers = admin(client)
    path = base + "/institutions"
    address = "office@newcampus.edu.in"
    data = dict(aicte_code="CAMPUS-123", aicte_approval_ref="REF123", name="New campus",
                institution_type="Engineering", state="Kerala", district="Kannur",
                address="Campus Road", contact_email=address, contact_phone="1234567890")
    messages = []
    monkeypatch.setattr(mail, "transmit", messages.append)
    assert client.post(path, headers=headers, json=dict(data, admin_password="Password123")).status_code == 422
    result = client.post(path, headers=headers, json=data)
    assert result.status_code == 201
    iid = result.json()["data"]["id"]
    assert client.post(path, headers=headers, json=dict(data, aicte_code="SECOND")).status_code == 409
    resend = f"{path}/{iid}/resend-activation"
    assert client.post(resend, headers=institution(client)).status_code == 403
    def deliver():
        assert mail.deliver_one(db_session)
        assert messages[-1]["To"] == address
        assert "institution account" in messages[-1]["Subject"]
        return messages[-1].get_body(("plain",)).get_content().splitlines()[2]
    code = deliver()
    assert client.post(resend, headers=headers).is_success
    def redeem(code, email=address):
        return client.post(base+"/accounts/redeem", json=dict(
            email=email, code=code, next_password="NewPassword123"))
    assert redeem(code).status_code == 400
    fresh = deliver()
    assert redeem(fresh, "wrong@newcampus.edu.in").status_code == 400
    def status(value):
        assert client.patch(f"{path}/{iid}/status", headers=headers,
                            json=dict(approval_status=value, reason="Check activation")).is_success
    status("SUSPENDED")
    assert redeem(fresh).status_code == 400
    assert client.post(resend, headers=headers).status_code == 409
    status("APPROVED")
    assert redeem(fresh).status_code == 400
    assert redeem(deliver()).is_success
    assert client.post(resend, headers=headers).status_code == 409
