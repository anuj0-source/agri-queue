from datetime import date
from io import BytesIO
from pathlib import Path
import httpx
from PIL import Image
from sqlalchemy import select
from conftest import auth_headers
from app.integrations.apaar_provider import OfficialAPAARProvider
from app.models.document import CardReview
from app.models.student import DuplicateFlag, Enrolment
from app.models.audit import AuditEvent
from app.models.intelligence import AnomalyRecord
from app.services.card_ocr import read_card, compare_card

SAMPLE = Path(__file__).resolve().parents[2] / "frontend/public/sample-apaar.png"
ROOT = "/api/v1/documents"


def accounts(client):
    student = auth_headers(client, "aarav.sharma@student.vidyasetu.in", "Student@2026")
    registrar = auth_headers(client, "registrar@piet.edu.in", "Inst@2026")
    rows = client.get(ROOT, headers=student).json()["data"]
    assert rows[0]["sandbox"] == "SANDBOX_MATCHED"
    return student, registrar, ROOT + "/" + str(rows[0]["enrolment_id"])


def test_real_ocr_and_local_approval(client, db_session):
    student, registrar, url = accounts(client)
    other = auth_headers(client, "admin@jsmt.edu.in", "Inst@2026")
    admin = auth_headers(client, "admin@aicte-india.org", "Aicte@2026")
    files = {"file": ("card.png", SAMPLE.read_bytes(), "image/png")}
    assert client.post(url, headers=student, files=files).status_code == 400
    assert client.post(url, headers=student, files={"file": ("fake.png", b"fake")},
                       data={"consent": "true"}).status_code == 422
    response = client.post(url, headers=student, files=files, data={"consent": "true"})
    assert response.status_code == 200, response.text
    card = response.json()["data"]
    assert card["status"] == "AWAITING_REVIEW"
    assert card["checks"] == {"apaar": "MATCH", "name": "MATCH", "dob": "MATCH"}
    preview = url + "/preview?version=1"
    assert client.get(preview, headers=other).status_code == 404
    assert client.get(preview, headers=admin).status_code == 403
    assert client.get(preview, headers=registrar).content.startswith(b"\xff\xd8")
    body = {"version": 1, "decision": "APPROVE", "reason": "Reviewed sample"}
    assert client.patch(url, headers=student, json=body).status_code == 403
    assert client.patch(url, headers=other, json=body).status_code == 404
    duplicate = db_session.scalar(select(DuplicateFlag))
    original = duplicate.primary_enrolment_id
    duplicate.primary_enrolment_id = card["enrolment_id"]
    db_session.commit()
    assert client.get(ROOT, headers=registrar).json()["data"][0]["duplicate"]
    assert client.patch(url, headers=registrar, json=body).status_code == 409
    duplicate.primary_enrolment_id = original
    db_session.commit()
    assert client.patch(url, headers=registrar, json=body).json()["data"]["status"] == "INSTITUTION_VERIFIED"
    assert client.patch(url, headers=registrar, json=body).status_code == 409
    assert db_session.scalar(select(CardReview)).preview is None
    result = client.get(ROOT, headers=admin).json()["data"][0]
    assert result["official"] == "PENDING_VERIFICATION"
    assert result["status"] == "INSTITUTION_VERIFIED"
    assert db_session.scalar(select(AuditEvent).filter_by(action="CARD_INSTITUTION_VERIFIED"))
    e = db_session.get(Enrolment, card["enrolment_id"])
    e.submitted_name = "Changed name"
    db_session.commit()
    assert client.get(ROOT, headers=student).json()["data"][0]["status"] == "RESUBMIT_REQUIRED"


def test_mismatch_rejection_and_withdrawal(client, db_session, monkeypatch):
    student, registrar, url = accounts(client)
    monkeypatch.setattr("app.routers.documents.read_card",
                        lambda data: ("APAAR: 123456789012\nName: Someone Else", b"preview"))
    def submit():
        return client.post(url, headers=student, files={"file": ("sample.png", b"data")},
                           data={"consent": "true"}).json()["data"]
    assert submit()["status"] == "MISMATCH_FLAGGED"
    finding = db_session.scalar(select(AnomalyRecord).filter_by(category="CARD_DATA_MISMATCH"))
    assert "apaar" in finding.evidence_json and "123456789012" not in finding.evidence_json
    body = {"decision": "APPROVE", "reason": "Review mismatch", "version": 1}
    assert client.patch(url, headers=registrar, json=body).status_code == 409
    body["decision"] = "REJECT"
    assert client.patch(url, headers=registrar, json=body).json()["data"]["status"] == "REJECTED"
    version = submit()["version"]
    assert client.delete(url + f"?version={version}", headers=student).status_code == 200
    assert db_session.scalar(select(CardReview)).preview is None
    assert client.get(ROOT, headers=registrar).json()["data"] == []


def test_pdf_and_uncertain_ocr():
    buffer = BytesIO()
    with Image.open(SAMPLE) as image:
        image.save(buffer, format="PDF", resolution=150)
    text, _ = read_card(buffer.getvalue())
    args = ("100000000001", "Aarav Sharma", date(2005, 4, 15))
    assert set(compare_card(text, *args).values()) == {"MATCH"}
    assert compare_card(text + "\n100000000002", *args)["apaar"] == "AMBIGUOUS"
    assert compare_card("missing", *args)["dob"] == "UNREADABLE"


def test_generic_success_is_not_verification():
    provider = OfficialAPAARProvider(base_url="https://example.org", api_key="test",
        transport=httpx.MockTransport(lambda req: httpx.Response(200, json={"status": "SUCCESS"})))
    assert provider.verify_identity("100000000001", "Aarav Sharma", date(2005, 4, 15)).recommended_status == "PENDING_VERIFICATION"
