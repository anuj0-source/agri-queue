import json
from sqlalchemy import select
from tests.test_workflows import base, institution, admin, other
from tests.conftest import auth_headers
from app.models.institution import Course
from app.models.student import Enrolment
from app.routers.intelligence import forecast
from app.services.credits import ledger


def test_preview(client,db_session):
    h=institution(client)
    csv="""apaar_id,full_name,dob,course_name,branch,academic_year,institution_student_id,admission_year,admission_date,email
bad,Test Student,2005-04-15,B.Tech,Computer Science & Engineering,2026-27,TEST-787,2026,2026-08-01,new@example.org
"""
    def upload(mode,changes):
        return client.post(base+"/enrolments/bulk-upload",headers=h,files={"file":("data.csv",csv,"text/csv")},
                           data=dict(mode=mode,changes=json.dumps(changes)))
    q=select(Enrolment).where(Enrolment.institution_student_id=="TEST-787")
    assert upload("preview",{}).json()["data"]["issues"]
    assert upload("confirm",{}).status_code==400
    fix={"2":{"apaar_id":"300000000787"}}
    preview=upload("preview",fix).json()["data"]
    assert "300000000787" not in str(preview)
    assert db_session.scalar(q) is None
    assert upload("confirm",fix).is_success,preview["issues"]
    assert db_session.scalar(q)


def test_outlook(client):
    url=base+"/intelligence/outlook"
    assert client.get(url,headers=institution(client)).status_code==403
    rows=client.get(url,headers=admin(client)).json()["data"]
    assert any(x["score"]>0 for x in rows)
    assert forecast({2022:1,2023:2}) is None
    assert forecast({2022:1,2023:2,2024:3})["estimate"]==4


def test_migrate(client,db_session):
    h=institution(client)
    dest=other(client)
    student=auth_headers(client,"aarav.sharma@student.vidyasetu.in","Student@2026")
    c=Course(institution_id=2,course_name="B.Tech",branch="Computing",academic_year="2026-27",degree_level="UG",approved_intake=5)
    db_session.add(c)
    db_session.commit()
    assert client.get(base+"/transfer-options/1",headers=student).json()["data"]
    url=base+"/credits/1"
    grade=dict(semester=1,code="CS",title="Programming",credits=3,points=8)
    assert client.put(url,headers=dest,json=grade).status_code==404
    assert client.put(url,headers=h,json=grade).is_success
    assert client.put(url,headers=h,json=grade).status_code==409
    assert client.put(url,headers=h,json=dict(grade,code="MA",credits=1,points=6)).is_success
    assert client.put(base+"/credit-target/1",headers=h,json={"required":10}).is_success
    assert client.get(base+"/credit-target",headers=h).json()["data"]["1"]==10
    url=base+"/transfers"
    req=dict(source=1,destination=c.id,reason="Moving home",consent=True)
    r=client.post(url,headers=student,json=req)
    assert r.is_success,r.text
    assert client.post(url,headers=student,json=req).status_code==409
    assert not client.get(url,headers=dest).json()["data"]
    url+="/"+str(r.json()["data"])
    def decide(who,action,roll=""):
        return client.post(url,headers=who,json=dict(action=action,roll=roll))
    assert decide(dest,"ACCEPTED","NEW1").status_code==403
    assert decide(h,"RELEASED").is_success
    assert decide(dest,"ACCEPTED").status_code==409
    assert db_session.get(Enrolment,1).enrolment_status=="ACTIVE"
    c.approved_intake=0
    db_session.commit()
    assert decide(dest,"ACCEPTED","NEW1").status_code==409
    assert db_session.get(Enrolment,1).enrolment_status=="ACTIVE"
    c.approved_intake=5
    db_session.commit()
    r=decide(dest,"ACCEPTED","NEW1")
    assert r.is_success,r.text
    db_session.expire_all()
    assert db_session.get(Enrolment,1).enrolment_status=="TRANSFERRED"
    new=db_session.scalar(select(Enrolment).where(Enrolment.institution_student_id=="NEW1"))
    assert new.student_identity_id==1
    assert ledger(db_session,new)["gpa"]==7.5
    assert ledger(db_session,new)["earned"]==4
    assert decide(dest,"ACCEPTED","NEW2").status_code==409
    entry=ledger(db_session,new)["entries"][0]
    assert client.delete(base+f"/credits/{new.id}/{entry['id']}",headers=dest).status_code==404


def test_graduation_grades(client,db_session):
    from datetime import date
    from app.models.workflows import Schedule
    from app.services.progression import graduation_block
    h=institution(client)
    e=db_session.get(Enrolment,1)
    db_session.merge(Schedule(course_id=1,maximum=2,months=6,first=date(2027,1,1),enabled=False))
    e.current_semester=2
    db_session.commit()
    url=base+"/credits/1"
    grade=dict(semester=1,code="CS",title="Programming",credits=3,points=3)
    assert client.put(url,headers=h,json=grade).is_success
    assert "failing" in graduation_block(db_session,e)
    assert client.put(base+"/credit-target/1",headers=h,json={"required":4}).is_success
    entry=ledger(db_session,e)["entries"][0]
    assert client.put(url,headers=h,json=dict(grade,id=entry["id"],points=8)).is_success
    assert "required credits" in graduation_block(db_session,e)
    assert client.put(url,headers=h,json=dict(grade,code="MA",points=4,credits=1)).is_success
    assert graduation_block(db_session,e) is None
    assert client.delete(url+"/"+str(entry["id"]),headers=h).is_success
    assert ledger(db_session,e)["earned"]==1



def test_excel_skip_and_recheck(client,db_session):
    from datetime import datetime
    from io import BytesIO
    from openpyxl import Workbook
    from app.models.upload import BulkUploadBatch
    from sqlalchemy import func
    h=institution(client)
    workbook=Workbook()
    sheet=workbook.active
    sheet.append("apaar_id full_name dob course_name branch academic_year institution_student_id admission_year admission_date".split())
    for apaar in ["bad","300000000987"]:
        sheet.append([apaar,"Sample Student",datetime(2004,1,30),"B.Tech","Computing","2026-27","X-987",2026,"2026-08-01"])
    data=BytesIO()
    workbook.save(data)
    def post(mode,changes):
        return client.post(base+"/enrolments/bulk-upload",headers=h,files={"file":("data.xlsx",data.getvalue())},
                           data=dict(mode=mode,changes=json.dumps(changes)))
    query=select(func.count()).select_from(BulkUploadBatch)
    before=db_session.scalar(query)
    preview=post("preview",{"2":None}).json()["data"]
    assert preview["rows"][0]["fields"]["dob"]=="2004-01-30"
    assert preview["issues"][0]["row_number"]==3
    edits={"2":None,"3":{"branch":"Computer Science & Engineering"}}
    assert post("preview",edits).is_success
    assert db_session.scalar(query)==before
    assert post("confirm",edits).is_success
    assert db_session.scalar(query)==before+1
