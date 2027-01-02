from datetime import date
from sqlalchemy import select
from app.core.config import get_settings
from app.models.student import Enrolment
from app.models.workflows import Schedule
from app.services import activation_mail, anomaly_service
from app.services.maintenance import advance
from tests.conftest import auth_headers
from tests.test_workflows import base, institution, other, admin
from tests.test_activation_mail import admission


def test_email_recovery(client, monkeypatch):
    sent = []
    monkeypatch.setattr(get_settings(), "SMTP_HOST", "test.invalid")
    monkeypatch.setattr(get_settings(), "SMTP_FROM", "sender@example.com")
    monkeypatch.setattr(activation_mail, "transmit", sent.append)
    url = base+"/accounts/"
    email = "aarav.sharma@student.vidyasetu.in"
    old = auth_headers(client,email,"Student@2026")
    for address in ["unknown@example.com",email,email]:
        assert client.post(url+"forgot",json=dict(email=address)).json()["data"] is True
    assert len(sent)==1
    code = sent[0].get_content().splitlines()[2]
    reset = dict(email=email,code=code,next_password="A-new-pass-456")
    assert client.post(url+"reset-by-email",json=reset).is_success
    assert client.post(url+"reset-by-email",json=reset).status_code==400
    assert client.get(base+"/auth/me",headers=old).status_code==401
    auth_headers(client,email,reset["next_password"])


def test_invitation_dashboard(client,db_session,monkeypatch):
    inst = institution(client)
    url = base+"/accounts/invitations"
    sent = []
    monkeypatch.setattr(activation_mail,"send_activation",lambda a,c:sent.append((a,c)))
    row=admission()
    eid=client.post(base+"/enrolments",headers=inst,json=row).json()["data"]["enrolment"]["id"]
    def state():
        return client.get(url+"?search=NEW-777",headers=inst).json()["data"][0]["status"]
    assert state()=="Queued"
    assert activation_mail.deliver_one(db_session)
    assert state()=="Sent"
    update=url+"/"+str(eid)
    new=dict(email="correct@example.org")
    assert client.post(update,headers=other(client),json=new).status_code==403
    assert client.post(update,headers=inst,json=new).is_success
    assert activation_mail.deliver_one(db_session)
    assert sent[-1][0]==new["email"]
    for i,expected in enumerate([400,200]):
        assert client.post(base+"/accounts/redeem", json=dict(**new,code=sent[i][1],next_password="Testpass9876")).status_code==expected
    assert state()=="Activated"
    assert client.post(update,headers=inst,json=new).status_code==409


def test_progress_and_certificate(client,db_session):
    inst,second=institution(client),other(client)
    student=auth_headers(client,"aarav.sharma@student.vidyasetu.in","Student@2026")
    e=db_session.scalar(select(Enrolment).where(Enrolment.student_identity_id==1))
    url=base+f"/progress/{e.id}"
    def change(action,**data):
        return client.post(url,headers=inst,json=dict(action=action,**data))
    assert client.post(url,headers=second,json=dict(action="REPEAT",note="repeat")).status_code==403
    assert change("BACKLOG",subjects=["Math","English"],note="Two papers outstanding").is_success
    db_session.add(Schedule(course_id=e.course_id,first=date(2026,9,1),months=6,maximum=8,enabled=True))
    db_session.commit()
    advance(db_session,today=date(2027,3,1))
    db_session.commit()
    assert e.current_semester==1
    data=dict(award="B.Tech",graduated="2026-12-01")
    assert change("RESUME",semester=1,note="Passed").status_code==409
    timeline=base+"/students/1/timeline"
    for row in client.get(timeline,headers=inst).json()["data"][0]["subjects"]:
        path=base+f"/backlogs/{row['id']}/clear"
        assert client.post(path,headers=second,json={}).status_code==404
        assert client.post(path,headers=inst,json={"result":75}).is_success
    assert all(s["cleared"] for s in client.get(timeline,headers=student).json()["data"][0]["subjects"])
    assert change("GRADUATE",**data).status_code==409
    assert change("RESUME",semester=1,note="Passed").is_success
    advance(db_session,today=date(2027,9,1))
    db_session.commit()
    assert e.current_semester==2
    assert change("GRADUATE",**data).status_code==409
    plan = db_session.get(Schedule,e.course_id)
    plan.maximum,plan.months = 2, 1
    db_session.commit()
    assert change("GRADUATE",**data).status_code==409
    grades = base+f"/credits/{e.id}"
    for sem, points in [(1,3),(2,8)]:
        grade = dict(semester=sem,code=f"CS{sem}",title="Computing",credits=1,points=points)
        assert client.put(grades,headers=inst,json=grade).is_success
    assert change("GRADUATE",**data).status_code==409
    record=client.get(timeline,headers=inst).json()["data"][0]
    failed=record["grade_backlogs"][0]
    assert failed["code"]=="CS1" and not record["graduation_eligible"]
    assert client.put(grades,headers=inst,json=dict(grade,id=failed["id"],semester=1,code="CS1",points=4)).is_success
    assert change("GRADUATE",**data).is_success
    assert e.enrolment_status=="COMPLETED"
    assert change("ALUMNI",alumni="Employed").is_success
    progress=client.get(base+"/students/1/timeline",headers=student).json()["data"][0]["progress"]
    assert progress["alumni"]=="Employed"
    export = base + "/analytics/reports/export?report_type=progress"
    assert progress["serial"] in client.get(export,headers=inst).text
    assert progress["serial"] not in client.get(export,headers=second).text
    download=base+"/certificates/"+progress["serial"]
    assert client.get(download,headers=student).content.startswith(b"%PDF")
    assert client.get(download,headers=second).status_code==404
    assert change("REVOKE",note="Correction required").is_success
    assert client.get(download,headers=student).status_code==404


def test_peer_alert_and_cleanup(client,db_session,monkeypatch):
    rows=[dict(course_id=i,institution_id=i,course_name="Test",branch="Branch",academic_year="2026-27",
               actual_enrolment=10 if i==1 else 75,total_permitted_seats=100) for i in range(1,9)]
    monkeypatch.setattr(anomaly_service,"get_national_intake_compliance",lambda db:rows)
    result=list(anomaly_service.peer_findings(db_session))
    assert len(result)==1 and result[0].category=="LOW_COHORT_FILL"
    rows.pop()
    assert not list(anomaly_service.peer_findings(db_session))
    assert client.get(base+"/validation/apaar/provider-status",headers=admin(client)).status_code==404
    response=client.get(base+"/enrolments?dashboard=true",headers=institution(client))
    assert "verification" not in response.text


def test_progress_upgrade_preserves_existing_records():
    from sqlalchemy import create_engine
    from app.core.database import upgrade_progress
    engine = create_engine("sqlite://")
    with engine.begin() as conn:
        conn.exec_driver_sql("CREATE TABLE academic_progress (enrolment_id INTEGER PRIMARY KEY, mode TEXT)")
        conn.exec_driver_sql("INSERT INTO academic_progress VALUES (1, 'REPEAT')")
    upgrade_progress(engine)
    with engine.begin() as conn:
        assert conn.exec_driver_sql("SELECT mode, delay FROM academic_progress").one() == ("REPEAT", 0)
        conn.exec_driver_sql("UPDATE academic_progress SET delay=2")
    upgrade_progress(engine)
    with engine.connect() as conn:
        assert conn.exec_driver_sql("SELECT delay FROM academic_progress").scalar_one() == 2
    engine.dispose()


def test_production_guard():
    from app.core.config import Settings
    from cryptography.fernet import Fernet
    import pytest
    config = Settings(_env_file=None, ENVIRONMENT="production", DATABASE_URL="sqlite://")
    with pytest.raises(RuntimeError):
        config.validate_deployment()
    config.DATABASE_URL="postgresql+psycopg://localhost/portal"
    config.DATA_KEY=Fernet.generate_key().decode()
    config.SECRET_KEY=Fernet.generate_key().decode()
    config.PORTAL_URL="https://portal.example.org"
    config.SMTP_HOST="smtp.example.org"
    config.SMTP_FROM="sender@example.org"
    config.validate_deployment()
    config.PORTAL_URL="http://portal.example.org"
    with pytest.raises(RuntimeError):
        config.validate_deployment()


def test_batch_review(client,db_session):
    inst= institution(client)
    url=base+"/promotions/1"
    plan=base+"/schedules/1"
    calendar=dict(first="2027-01-01",months=6,maximum=8,enabled=False)
    assert client.put(plan,headers=inst,json=calendar).is_success
    assert client.get(url,headers=other(client)).status_code==404
    rows=client.get(url,headers=inst).json()["data"]
    ids=[r["id"] for r in rows if not r["block"]][:3]
    assert len(ids)==3
    def batch(selected):
        return client.post(url,headers=inst,json=dict(semester=1,ids=selected))
    assert client.post(base+f"/progress/{ids[0]}",headers=inst,
        json=dict(action="BACKLOG",subjects=["Math"],semester=1,note="Pending result")).is_success
    assert batch(ids).status_code==409
    db_session.expire_all()
    assert db_session.get(Enrolment,ids[1]).current_semester==1
    assert batch(ids[1:]).json()["data"]==2
    assert batch(ids[1:]).status_code==409
    assert client.patch(base+f"/enrolments/{ids[1]}",headers=inst,
        json=dict(enrolment_status="COMPLETED",reason="Manual")).status_code==409
    assert client.put(plan,headers=inst,json=dict(calendar,enabled=True)).is_success
    assert client.get(url,headers=inst).status_code==409


def test_student_change_address(client,monkeypatch):
    old="aarav.sharma@student.vidyasetu.in"
    password="Student@2026"
    auth=auth_headers(client,old,password)
    settings=get_settings()
    monkeypatch.setattr(settings,"SMTP_HOST","test.invalid")
    monkeypatch.setattr(settings,"SMTP_FROM","sender@example.org")
    sent=[]
    monkeypatch.setattr(activation_mail,"send_address_code",lambda a,c:sent.append((a,c)))
    url=base+"/accounts/email/"
    form=dict(email="new-login@example.org",password=password)
    assert client.post(url+"request",headers=institution(client),json=form).status_code==403
    assert client.post(url+"request",headers=auth,json=dict(form,password="bad")).status_code==400
    assert client.post(url+"request",headers=auth,json=form).is_success
    assert sent[0][0]==form["email"]
    confirm=dict(email=form["email"],code=sent[0][1])
    assert client.post(url+"confirm",headers=auth,json=dict(confirm,email="different@example.org")).status_code==400
    assert client.get(base+"/auth/me",headers=auth).json()["data"]["email"]==old
    assert client.post(url+"confirm",headers=auth,json=confirm).is_success
    assert client.get(base+"/auth/me",headers=auth).status_code==401
    current=auth_headers(client,form["email"],password)
    assert client.post(url+"confirm",headers=current,json=confirm).status_code==400
