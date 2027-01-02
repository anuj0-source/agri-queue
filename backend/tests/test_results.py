from io import BytesIO
from openpyxl import load_workbook
from sqlalchemy import select
from app.models.student import Enrolment
from app.models.workflows import CreditEntry
from app.services.credits import ledger
from tests.test_workflows import base, institution, other, admin


def test_results(client, db_session):
    user = institution(client)
    url = base + "/semester-results/1/1"
    assert client.get(url + "/template", headers=other(client)).status_code == 404
    assert client.get(url + "/template", headers=admin(client)).status_code == 403
    response = client.get(url + "/template?subjects=2", headers=user)
    assert response.is_success, response.text
    book = load_workbook(BytesIO(response.content))
    sheet = book.active
    total = (sheet.max_row-1)//2
    assert total >= 2

    def send(token="", endpoint=url):
        data = BytesIO()
        book.save(data)
        return client.post(endpoint, headers=user, data={"confirm":token},
                           files={"file":("grades.xlsx",data.getvalue())})

    for row in (2, 3, total+2):
        values = ["CS", "Computing", 3, 80, 100, 8] if row <= 3 else ["MA", "Math", 1, 60, 100, 6]
        for col, value in enumerate(values, 3):
            sheet.cell(row,col).value = value
    assert send(endpoint=base+"/semester-results/1/2").status_code == 422
    sheet["I2"] = 8
    sheet["F3"] = 105
    bad = send().json()["data"]
    assert len(bad["errors"]) == 2
    assert send(bad["token"]).status_code == 409
    assert not db_session.scalar(select(CreditEntry))
    sheet["I2"] = 7.5
    sheet["F3"] = 80
    preview = send().json()["data"]
    assert not preview["errors"] and preview["count"] == 3
    assert preview["students"][0]["sgpa"] == 7.5
    assert not db_session.scalar(select(CreditEntry))
    sheet["F3"] = 81
    assert send(preview["token"]).status_code == 409
    sheet["F3"] = 80
    batch = send(preview["token"]).json()["data"]["batch"]
    path = base+f"/semester-results/batches/{batch}/"
    assert not db_session.scalar(select(CreditEntry))
    assert client.post(path+"publish",headers=user).status_code==409
    assert client.post(path+"approve",headers=other(client)).status_code==404
    assert client.post(path+"approve",headers=user).is_success
    assert not db_session.scalar(select(CreditEntry))
    assert client.post(path+"publish",headers=user).json()["data"] == {"count":3, "updated":2}
    assert client.post(path+"publish",headers=user).status_code==409
    assert send().json()["data"]["count"] == 0
    sheet["F3"] = 81
    assert send().json()["data"]["students"][1]["results"][0]["previous"]["marks"]==80
    result = ledger(db_session, db_session.get(Enrolment,preview["students"][0]["id"]))
    assert result["gpa"] == 7.5
    assert result["entries"][0]["marks"] == 80


def test_csv_results(client, db_session):
    from app.routers.results import HEADERS
    user = institution(client)
    student = db_session.get(Enrolment, 1)
    url = base + f"/semester-results/{student.course_id}/1"
    identity = f"{student.institution_student_id},{student.submitted_name}"
    row = identity + ",CS01,Theory,3,18,25,7.25"

    def send(lines, token=""):
        data = ",".join(HEADERS[:-1]) + "\n" + lines
        return client.post(url, headers=user, data={"confirm":token},
                           files={"file":("results.csv", data.encode())}).json()["data"]

    assert send(row + "\n" + row)["errors"]
    assert send(row.replace(identity,"unknown,Missing"))["errors"]
    assert send(row.replace(identity,student.institution_student_id + ",Wrong"))["errors"]
    assert send(row.replace("7.25","11"))["errors"]
    preview = send(row)
    def publish(batch):
        path = base+f"/semester-results/batches/{batch}/"
        assert client.post(path+"approve",headers=user).is_success
        assert client.post(path+"publish",headers=user).json()["data"]["updated"]==1
    publish(send(row, preview["token"])["batch"])
    entry = ledger(db_session,student)["entries"][0]
    assert entry["max_marks"] == 25
    correction=client.put(base+"/credits/1",headers=user,json=dict(
        id=entry["id"], semester=1, code="CS01", title="Theory", credits=3,
        points=7.5, marks=19, max_marks=25))
    publish(correction.json()["data"]["batch"])
    db_session.expire_all()
    assert ledger(db_session,student)["entries"][0]["marks"] == 19


def test_read_documents(client, db_session):
    from reportlab.pdfgen.canvas import Canvas
    from openpyxl import Workbook
    user = institution(client)
    student = db_session.get(Enrolment, 1)
    url = base + f"/semester-results/{student.course_id}/1/extract"

    def read(filename, data):
        response = client.post(url, headers=user, files={"file":(filename,data.getvalue())})
        assert response.is_success, response.text
        return response.json()["data"]["rows"]

    pdf = BytesIO()
    canvas = Canvas(pdf)
    for index in range(2):
        canvas.drawString(30,800,"Roll No: "+student.institution_student_id)
        canvas.drawString(30,770,"Name: "+student.submitted_name)
        canvas.drawString(30,730,"Subject Code   Subject Name   Credits   Marks   Max Marks   Grade Points")
        canvas.drawString(30,700,f"CS{index}   Computer Science   4   87   100   9")
        canvas.showPage()
    canvas.save()
    rows = read("report.pdf",pdf)
    assert len(rows)==2
    assert rows[0]["values"][2:8]==["CS0","Computer Science","4","87","100","9"]
    assert rows[1]["source"]=="Page 2"
    book = Workbook()
    sheet = book.active
    sheet.append(["Result register"])
    sheet.append(["Roll No", "CS01 Marks","CS01 Max","CS01 GP","CS01 Cr","MA02 Score","MA02 GP"])
    sheet.append([student.institution_student_id,88,100,9,4,76,8])
    sheet = book.create_sheet("More")
    sheet.append(["Enrollment No","Subject Code","Subject Name","Marks obtained","Max marks","Credits","GP"])
    sheet.append([student.institution_student_id,"IT5","Practical",41,50,1,8])
    data = BytesIO()
    book.save(data)
    rows = read("grades.xlsx",data)
    assert len(rows)==3
    assert rows[0]["values"][1:8]==[student.submitted_name,"CS01","","4","88","100","9"]
    assert rows[2]["values"][2:8]==["IT5","Practical","1","41","50","8"]
    assert not db_session.scalar(select(CreditEntry))


def test_local_reader_fallback(client, db_session, monkeypatch):
    from app.services import result_reader as reader
    from reportlab.pdfgen.canvas import Canvas
    student = db_session.get(Enrolment,1)
    data = BytesIO()
    pdf = Canvas(data)
    pdf.drawString(20,700,"Score report for " + student.institution_student_id + ": CS202 Theory marks 85 out of 100")
    pdf.showPage()
    pdf.drawString(20,700,"No readable result for this section, student marks 000")
    pdf.save()

    def infer(text, timeout):
        if "Theory" in text:
            return [[student.institution_student_id,"","CS202","Theory","","85","100","",""]]
        return []

    monkeypatch.setattr(reader,"model_rows",infer)
    url = base + f"/semester-results/{student.course_id}/1/extract"
    response = client.post(url,headers=institution(client),files={"file":("grades.pdf",data.getvalue())})
    result = response.json()["data"]
    assert result["rows"][0]["values"][1] == student.submitted_name
    assert "AI" in result["rows"][0]["source"]
    assert "Page 2" in result["warnings"][0]
    assert not db_session.scalar(select(CreditEntry))


def test_result_progression(client, db_session, monkeypatch):
    from datetime import date
    from app.models.workflows import Schedule
    from app.services.progression import graduation_block
    from app.services.maintenance import advance
    from app.routers.results import HEADERS
    from tests.conftest import auth_headers
    user = institution(client)
    learner = auth_headers(client,"aarav.sharma@student.vidyasetu.in","Student@2026")
    e = db_session.get(Enrolment,1)
    db_session.add(Schedule(course_id=1,maximum=2,months=6,first=date(2026,10,1),enabled=True,applied=0))
    db_session.commit()
    url = base+"/semester-results"
    for term,code in [(1,"CS101"),(2,"CS201")]:
        assert client.put(f"{url}/1/{term}/rules",headers=user,json={
            "bands":[[0,0],[40,4],[80,9]],"subjects":[code]}).is_success
    advance(db_session,today=date(2027,1,1))
    db_session.commit()
    assert e.current_semester == 1

    def publish(term, marks):
        endpoint=f"{url}/1/{term}"
        file=",".join(HEADERS)+"\n"+f"{e.institution_student_id},{e.submitted_name},CS{term}01,Programming,4,{marks},50,,"
        def send(token=""):
            return client.post(endpoint,headers=user,files={"file":("results.csv",file)},
                               data={"confirm":token}).json()["data"]
        preview=send()
        assert not preview["errors"]
        bid=send(preview["token"])["batch"]
        path=f"{url}/batches/{bid}"
        assert client.get(path,headers=learner).status_code==403
        assert client.post(path+"/approve",headers=user).is_success
        assert client.post(path+"/publish",headers=user).is_success
        db_session.expire_all()
        advance(db_session,today=date(2027,1,1))
        db_session.commit()

    def timeline():
        return client.get(base+"/students/1/timeline",headers=learner).json()["data"][0]
    publish(1,19)
    assert e.current_semester==1
    assert timeline()["grade_backlogs"][0]["code"]=="CS101"
    publish(1,40)
    assert not timeline()["grade_backlogs"]
    assert e.current_semester==2
    assert "CS201" in graduation_block(db_session,e)
    publish(2,19)
    assert "failing subject grades: CS201" in graduation_block(db_session,e)
    assert not timeline()["graduation_eligible"]
    publish(2,20)
    assert graduation_block(db_session,e) is None
    history = timeline()
    assert history["credits"]["gpa"]==6.5
    assert [x["cumulative"] for x in history["credits"]["terms"]] == [9,6.5]
    assert history["cohort"]==e.academic_year and history["final_semester"]==2
    assert {x["semester"] for x in history["events"] if x["action"]=="SEMESTER_RESULTS_IMPORTED"}=={1,2}
    assert any(x["action"]=="BACKLOG_CLEARED" and x["semester"]==1 and x["subject"]=="CS101"
               for x in history["events"])
    from app.routers import activity
    monkeypatch.setattr(activity,"local_date",lambda:date(2026,12,1))
    assert timeline()["graduation_eligible"] is False
    monkeypatch.setattr(activity,"local_date",lambda:date(2027,9,1))
    assert timeline()["graduation_eligible"] is True
    assert client.get(url+"/records/1/pdf",headers=learner).content.startswith(b"%PDF")
    assert client.get(url+"/records/1/pdf?semester=1",headers=user).content.startswith(b"%PDF")
    assert client.get(url+"/records/2/pdf",headers=learner).status_code==404
    assert client.get(url+"/records/1/pdf",headers=other(client)).status_code==404
    assert client.get(url+"/performance/1/summary",headers=other(client)).status_code==404
    stats=client.get(url+"/performance/1/summary",headers=admin(client)).json()["data"]
    assert stats["trend"][1]["cgpa"]==6.5
