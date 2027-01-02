from datetime import date
import pyotp
from sqlalchemy import text
from tests.conftest import auth_headers
from app.services.maintenance import advance
from app.services.anomaly_service import scan_and_persist_anomalies

base = "/api/v1"


def institution(client):
    return auth_headers(client,"registrar@piet.edu.in","Inst@2026")


def admin(client):
    return auth_headers(client,"admin@aicte-india.org","Aicte@2026")


def other(client):
    return auth_headers(client,"admin@jsmt.edu.in","Inst@2026")


def test_activation_recovery_and_mfa(client, db_session):
    assert db_session.scalar(text("select count(*) from student_identities where length(apaar_id)=12")) == 0
    inst = institution(client)
    row = client.get(base+"/enrolments?search=Priya",headers=inst).json()["data"][0]
    issue = base+"/accounts/issue"
    assert client.post(issue,headers=other(client),json={"enrolment_id":row["id"]}).status_code == 403
    token = client.post(issue,headers=inst,json={"enrolment_id":row["id"]}).json()["data"]
    url = base+"/accounts/redeem"
    form = dict(email="priya@campus.edu.in", next_password="Abc123",code=token)
    assert client.post(url,json=dict(form,next_password="Abc12")).status_code == 422
    result = client.post(url,json=form)
    assert result.status_code == 200, result.text
    assert client.post(url,json=form).status_code == 400
    user = auth_headers(client,form["email"],form["next_password"])
    path = base+"/accounts/security/"
    data = {"password":form["next_password"]}
    secret = client.post(path+"setup",json=data,headers=user).json()["data"]
    data["otp"]=pyotp.TOTP(secret).now()
    recovery = client.post(path+"enable",json=data,headers=user).json()["data"]
    assert client.get(base+"/auth/me",headers=user).status_code == 401
    assert client.post(base+"/auth/login",json={"email":form["email"],"password":data["password"]}).status_code == 401
    form.update(code=recovery,next_password="Renewed@987")
    assert client.post(url,json=form).status_code == 200
    assert client.post(url,json=form).status_code == 400
    auth_headers(client,form["email"],form["next_password"])


def test_response_and_closure(client):
    inst, national, unrelated = institution(client), admin(client), other(client)
    path = base+"/intelligence/anomalies"
    findings = client.post(path+"/scan",headers=national).json()["data"]
    item = next(a for a in findings if a["category"]=="EXCESS_ENROLMENT")
    payload=dict(request_clarification=True,reviewer_notes="Explain intake",investigation_status="UNDER_REVIEW")
    assert client.patch(path+"/"+str(item["id"]),headers=national,json=payload).status_code==200
    case = client.get(base+"/cases",headers=inst).json()["data"][0]
    url=base+"/cases/"+str(case["id"])
    msg=dict(state="RESPONDED",body="Checked the seats",revision=1)
    assert client.post(url,headers=unrelated,json=msg).status_code==404
    assert client.post(url,headers=inst,json=msg).status_code==200
    msg.update(state="CLOSED",revision=2)
    assert client.post(url,headers=inst,json=msg).status_code==403
    assert client.post(url,headers=national,json=msg).status_code==200
    assert len(client.get(base+"/cases",headers=inst).json()["data"][0]["messages"])==3


def test_branch_and_reconciliation(client,db_session):
    inst = institution(client)
    student = auth_headers(client,"aarav.sharma@student.vidyasetu.in","Student@2026")
    course = client.get(base+"/student/wallet",headers=student).json()["data"]["enrolments"][0]
    assert any(a["category"]=="EXCESS_ENROLMENT" for a in scan_and_persist_anomalies(db_session))
    branch = course["branches"][0]
    cid=client.post(base+"/student/corrections",headers=student,json={
        "enrolment_id":course["id"],"requested_field":"branch","requested_value":branch,"notes":"Correct branch"
    }).json()["data"]["id"]
    url=base+"/enrolments/corrections/"+str(cid)
    body=dict(decision="APPROVED",reviewer_notes="Checked admission")
    assert client.patch(url,json=body,headers=inst).status_code==200
    assert client.patch(url,json=body,headers=inst).status_code==409
    assert client.get(base+"/student/wallet",headers=student).json()["data"]["enrolments"][0]["branch"]==branch
    assert not any(a["category"]=="EXCESS_ENROLMENT" for a in scan_and_persist_anomalies(db_session))


def test_schedule_records_and_consent(client,db_session):
    inst,second=institution(client),other(client)
    student=auth_headers(client,"aarav.sharma@student.vidyasetu.in","Student@2026")
    row=client.get(base+"/enrolments?search=Aarav",headers=inst).json()["data"][0]
    eid,sid=row["id"],row["student_identity_id"]
    schedule=base+"/schedules/"+str(row["course_id"])
    payload=dict(first="2030-01-31",months=6,maximum=8,enabled=True)
    assert client.put(schedule,headers=second,json=payload).status_code==404
    assert client.put(schedule,headers=inst,json=payload).status_code==200
    advance(db_session,today=date(2030,7,31))
    db_session.commit()
    assert client.get(base+"/student/wallet",headers=student).json()["data"]["enrolments"][0]["current_semester"]==3
    records=base+"/achievements/"
    award=client.post(records+str(eid),headers=inst,data=dict(semester=1,kind="Result",awarded="2026-08-06",title="Math A"),
                      files={"document":("record.pdf",b"%PDF-1.4\n%%EOF","application/pdf")})
    assert award.status_code==200,award.text
    url=records+str(sid)+"/"+str(award.json()["data"])+"/file"
    assert client.get(url,headers=student).status_code==200
    assert client.get(url,headers=second).status_code==404
    assert client.post(base+"/consents/2?granted=true",headers=student).status_code==403
    admission=client.post(base+"/enrolments",headers=second,json=dict(apaar_id="100000000001",
        full_name="Aarav Sharma",dob="2005-04-15",course_id=3,institution_student_id="TEST-X",
        admission_year=2026,academic_year="2026-27",admission_date="2026-08-15"))
    other_id=admission.json()["data"]["enrolment"]["id"]
    client.post(base+f"/enrolments/{other_id}/decision",headers=second,json={"allow":True})
    for granted,expected in [("true",200),("false",404)]:
        assert client.post(base+"/consents/2?granted="+granted,headers=student).status_code==200
        assert client.get(url,headers=second).status_code==expected


def test_duplicate_resolution_requires_correction(client):
    national,inst,second=admin(client),institution(client),other(client)
    url=base+"/validation/duplicates"
    flag=client.get(url,headers=national).json()["data"][0]
    response=client.patch(url+"/"+str(flag["id"]),headers=national,json={
        "investigation_status":"CONFIRMED_DUPLICATE","investigator_notes":"Evidence checked"})
    assert response.status_code==200
    cases=client.get(base+"/cases",headers=national).json()["data"]
    assert len(cases)==2
    for user in (inst,second):
        case=client.get(base+"/cases",headers=user).json()["data"][0]
        assert len(case["messages"])==1
        assert client.post(base+"/cases/"+str(case["id"]),headers=user,json={
            "state":"RESPONDED","body":"Review complete","revision":1}).status_code==200
    decision=dict(state="CLOSED",body="Correction accepted",revision=2)
    assert client.post(base+"/cases/"+str(cases[0]["id"]),headers=national,json=decision).status_code==409
    eid=flag["conflicting_enrolment"]["enrolment_id"]
    assert client.patch(base+f"/enrolments/{eid}",headers=second,json={
        "enrolment_status":"REMOVED","reason":"Duplicate verified"}).status_code==200
    for case in cases:
        assert client.post(base+"/cases/"+str(case["id"]),headers=national,json=decision).status_code==200
    assert client.get(url,headers=national).json()["data"][0]["investigation_status"]=="RESOLVED_CORRECTED"


def test_notifications_and_existing_data(client,db_session):
    from app.services.admissions import notify
    from app.core.vault import protect_existing
    inst=institution(client)
    for n in range(63):
        notify(db_session,"TEST",str(n),institution=1,target=f"record:{n+1}")
    db_session.commit()
    path=base+"/notifications"
    first=client.get(path,headers=inst).json()
    assert first["meta"]["unread"]>=63 and len(first["data"])==50
    assert first["data"][0]["target"]=="record:63"
    page=client.get(path+"?before="+str(first["data"][-1]["id"]),headers=inst).json()
    assert page["data"][0]["message"]=="12"
    db_session.execute(text("update student_identities set apaar_id='100000000001' where id=1"))
    db_session.commit()
    protect_existing(db_session.get_bind())
    protect_existing(db_session.get_bind())
    assert db_session.scalar(text("select length(apaar_id) from student_identities where id=1"))>12
    assert client.get(base+"/enrolments?dashboard=true",headers=inst).status_code==200


def test_notifications_clear_snapshot(client, db_session):
    from app.services.admissions import notify
    inst, national = institution(client), admin(client)
    path = base + "/notifications"
    notify(db_session, "TEST", "private")
    for n in range(55):
        notify(db_session, "TEST", str(n), institution=1, target="record:1")
    db_session.commit()
    first = client.get(path, headers=inst).json()
    assert first["meta"]["has_more"]
    latest = first["data"][0]["id"]
    assert client.post(f"{path}/read/{latest - 1}", headers=inst).is_success
    notify(db_session, "TEST", "new arrival", institution=1)
    db_session.commit()
    for _ in range(2):
        assert client.post(f"{path}/clear/{latest}", headers=inst).is_success
    remaining = client.get(path, headers=inst).json()
    assert [n["message"] for n in remaining["data"]] == ["new arrival"]
    assert remaining["meta"]["unread"] == 1 and not remaining["meta"]["has_more"]
    assert client.get(path, headers=national).json()["data"][0]["message"] == "private"
    newest = remaining["data"][0]["id"]
    assert client.post(f"{path}/clear/{newest}", headers=inst).is_success
    empty = client.get(path, headers=inst).json()
    assert empty["data"] == [] and empty["meta"]["unread"] == 0
