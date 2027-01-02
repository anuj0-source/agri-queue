"""Institution-scoped semester mark sheets. Preview and commit use the same validation."""
import csv
import hashlib
import io
import json
from collections import defaultdict
from zipfile import ZipFile

from typing import Literal
from fastapi import APIRouter, Depends, Form, HTTPException, Query, Response, UploadFile
from openpyxl import Workbook, load_workbook
from openpyxl.styles import Font, PatternFill
from openpyxl.utils import get_column_letter
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.deps import get_current_user, require_roles
from app.core.responses import ok_response
from app.models.institution import Course
from app.models.student import Enrolment
from app.models.workflows import CreditEntry, ResultBatch, SemesterRule
from app.core.vault import seal, reveal
from app.services.grading import grade_points, managed
from app.routers.academic import Grade
from app.routers.workflows import audit, registrar
from app.services.admissions import notify
from app.services.credits import aggregate
from app.services.result_reader import FIELDS, extract

router = APIRouter(prefix="/semester-results", tags=["Semester results"])
HEADERS = FIELDS
LIMIT = 10000


class Result(Grade):
    marks: float = Field(ge=0, le=100000, multiple_of=.01)
    max_marks: float = Field(gt=0, le=100000, multiple_of=.01)
    cgpa: float | None = Field(None, ge=0, le=10, multiple_of=.01)


def roster(db, user, course, semester, lock=False):
    c = db.get(Course, course)
    if not c or c.institution_id != user.institution_id:
        raise HTTPException(404, "Course not found.")
    q = select(Enrolment).where(
        Enrolment.course_id == course, Enrolment.institution_id == user.institution_id,
        Enrolment.enrolment_status == "ACTIVE", Enrolment.current_semester >= semester,
    ).order_by(Enrolment.institution_student_id, Enrolment.id)
    return db.scalars(q.with_for_update() if lock else q).all()


@router.get("/{course}/{semester}/template")
def template(course: int, semester: int, subjects: int = Query(1, ge=1, le=30),
             user=Depends(registrar), db: Session = Depends(get_db)):
    students = roster(db, user, course, semester)
    if not students or not 1 <= semester <= 12:
        raise HTTPException(422, "No active students have reached this semester.")
    if len(students) * subjects > LIMIT:
        raise HTTPException(422, "Choose fewer subjects per file (10,000 rows maximum).")
    book = Workbook()
    sheet = book.active
    sheet.title = f"Course {course} Sem {semester}"
    sheet.freeze_panes = "C2"
    sheet.append(HEADERS)
    for cell, width in zip(sheet[1], [23, 34, 19, 38, 13, 13, 15, 17, 12]):
        cell.font = Font(color="FFFFFF", bold=True)
        cell.fill = PatternFill("solid", fgColor="165948")
        sheet.column_dimensions[get_column_letter(cell.column)].width = width
    row_number = 1
    for _ in range(subjects):
        for student in students:
            row_number += 1
            sheet.append([student.institution_student_id, student.submitted_name])
            for col in (1, 2, 3):
                cell = sheet.cell(row_number, col)
                cell.data_type = "s"
                cell.number_format = "@"
    data = io.BytesIO()
    book.save(data)
    return Response(data.getvalue(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Cache-Control": "no-store", "Content-Disposition": "attachment; filename=results.xlsx"})


def read_rows(file, course, semester):
    content = file.file.read(5_000_001)
    if len(content) > 5_000_000:
        raise HTTPException(413, "Choose a file smaller than 5 MB.")
    name = (file.filename or "").lower()
    book = None
    try:
        if name.endswith(".csv"):
            rows = csv.reader(io.StringIO(content.decode("utf-8-sig")), strict=True)
        elif name.endswith(".xlsx"):
            with ZipFile(io.BytesIO(content)) as archive:
                if sum(x.file_size for x in archive.infolist()) > 30_000_000:
                    raise HTTPException(413, "Workbook is too large.")
            book = load_workbook(io.BytesIO(content), read_only=True)
            if len(book.sheetnames) != 1:
                raise HTTPException(422, "Upload one worksheet at a time.")
            sheet = book.active
            if sheet.title.startswith("Course ") and sheet.title != f"Course {course} Sem {semester}":
                raise HTTPException(422, "Select the course and semester used for this template.")
            sheet.reset_dimensions()
            rows = sheet.iter_rows(values_only=True, max_col=len(HEADERS)+1)
        else:
            raise HTTPException(422, "Choose an Excel (.xlsx) or UTF-8 CSV file.")
        data = []
        for number, row in enumerate(rows, 1):
            if number > LIMIT + 1 or len(row) > 40:
                raise HTTPException(422, "Use the template with at most 10,000 results.")
            values = [str(v).strip() if v is not None else "" for v in row]
            while values and not values[-1]:
                values.pop()
            if number == 1:
                if tuple(values) not in (HEADERS, HEADERS[:-1]):
                    raise HTTPException(422, "Use the column headings in the semester results template.")
            elif len(values) > 2:
                data.append((number, values + [""] * (len(HEADERS)-len(values))))
        if not data:
            raise HTTPException(422, "Fill in at least one subject result.")
        return data
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(422, "Cannot read file. Use a valid Excel workbook or UTF-8 CSV.") from exc
    finally:
        if book:
            book.close()


@router.post("/{course}/{semester}/extract")
def extract_results(course: int, semester: int, file: UploadFile,
                    user=Depends(registrar), db: Session = Depends(get_db)):
    students = roster(db, user, course, semester)
    if not students or not 1 <= semester <= 12:
        raise HTTPException(422, "No active students have reached this semester.")
    rule = db.get(SemesterRule,(course,semester))
    draft = extract(file, students, course, semester)
    for row in draft["rows"]:
        v = row["values"]
        points = grade_points(rule, v[5], v[6])
        if points is not None and not v[7]:
            v[7] = str(points)
    return ok_response(draft)


@router.post("/{course}/{semester}")
def upload(course: int, semester: int, file: UploadFile, confirm: str = Form(""),
           user=Depends(registrar), db: Session = Depends(get_db)):
    if not 1 <= semester <= 12:
        raise HTTPException(422, "Choose semester 1–12.")
    rows = read_rows(file, course, semester)
    return evaluate(db, user, course, semester, rows, confirm)


def evaluate(db, user, course, semester, rows, confirm="", publish=False):
    students = roster(db, user, course, semester, lock=bool(confirm))
    rule = db.get(SemesterRule,(course,semester))
    if managed(db,course) and not rule:
        raise HTTPException(409, "Set required subjects for this semester first.")
    by_roll = defaultdict(list)
    for student in students:
        by_roll[student.institution_student_id.strip().casefold()].append(student)
    existing = defaultdict(dict)
    for entry in db.scalars(select(CreditEntry).join(Enrolment).where(
            Enrolment.course_id == course, Enrolment.institution_id == user.institution_id,
            Enrolment.enrolment_status == "ACTIVE")):
        existing[entry.enrolment_id][entry.code] = entry

    errors, summary, pending = [], [], []
    seen, definitions, expected = set(), {}, {}
    grouped = defaultdict(list)
    for number, values in rows:
        try:
            if len(values) != len(HEADERS):
                raise ValueError("Unexpected columns.")
            roll, name, code, title, credits, marks, maximum, points, cgpa = values
            matches = by_roll[roll.casefold()]
            if not roll or len(matches) != 1:
                raise ValueError("Student ID must match one active student who has reached this semester.")
            e = matches[0]
            if name.casefold() != e.submitted_name.strip().casefold():
                raise ValueError("Name does not match student ID. Check the roster.")
            calculated = grade_points(rule, marks, maximum)
            if calculated is not None and not points:
                points = calculated
            r = Result(semester=semester, code=code.upper(), title=title, credits=credits,
                       points=points, marks=marks, max_marks=maximum, cgpa=cgpa or None)
            if calculated is not None and r.points != calculated:
                raise ValueError(f"Grade points should be {calculated} under this semester's grading rules.")
            if r.marks > r.max_marks:
                raise ValueError("Marks exceed maximum marks.")
            if (e.id, r.code) in seen:
                raise ValueError("Duplicate student and subject in this file.")
            seen.add((e.id, r.code))
            definition = (r.title, r.credits, r.max_marks)
            if definitions.setdefault(r.code, definition) != definition:
                raise ValueError("Use consistent subject title, credits and maximum marks.")
            if r.cgpa is not None and expected.setdefault(e.id, r.cgpa) != r.cgpa:
                raise ValueError("Conflicting CGPA for this student.")
            fields = r.model_dump(exclude={"cgpa", "id"})
            old = existing[e.id].get(r.code)
            if old and (old.transferred or old.semester != semester):
                raise ValueError("Cannot replace a transferred result or a different semester.")
            unchanged = bool(old and all(getattr(old,k)==v for k,v in fields.items()))
            previous = {k:getattr(old,k) for k in fields} if old and not unchanged else None
            grouped[e.id].append(dict(**fields, unchanged=unchanged, previous=previous))
        except ValidationError as exc:
            problem = exc.errors()[0]
            errors.append(f"Row {number}: {problem['loc'][0]} — {problem['msg']}")
        except ValueError as exc:
            errors.append(f"Row {number}: {exc}")

    for student in students:
        eid = student.id
        if eid not in grouped:
            continue
        additions = [CreditEntry(enrolment_id=eid, **{k:v for k,v in item.items() if k not in ("unchanged","previous")})
                     for item in grouped[eid] if not item["unchanged"]]
        replaced = {x.code for x in additions}
        all_grades = [x for x in existing[eid].values() if x.code not in replaced] + additions
        cgpa = aggregate(all_grades)["gpa"]
        sgpa = aggregate([x for x in all_grades if x.semester == semester])["gpa"]
        if eid in expected and expected[eid] != cgpa:
            errors.append(f"{student.institution_student_id}: supplied CGPA {expected[eid]:.2f} differs from calculated {cgpa:.2f}.")
        summary.append(dict(id=eid, roll=student.institution_student_id, name=student.submitted_name,
                            cgpa=cgpa, sgpa=sgpa, results=grouped[eid]))
        if additions:
            pending.append((student, additions))

    count = sum(len(items) for _, items in pending)
    config = [rule.bands,rule.subjects] if rule else None
    token = hashlib.sha256(json.dumps([course, semester, config, summary]).encode()).hexdigest()
    if not confirm:
        return ok_response(dict(students=summary, eligible=len(students), count=count,
                                errors=errors, token=token))
    if errors or not count or confirm != token:
        raise HTTPException(409, "Results changed or contain errors. Preview again before importing.")
    if not publish:
        batch = ResultBatch(course_id=course, semester=semester, state="DRAFT", count=count, author=user.id,
            payload=seal(json.dumps(dict(rows=rows,token=token,students=summary))))
        db.add(batch)
        db.flush()
        audit(db,user,"RESULT_BATCH",batch.id,"RESULT_DRAFT_SAVED",{"count":count})
        db.commit()
        return ok_response(dict(batch=batch.id,count=count))
    try:
        for student, items in pending:
            for item in items:
                old = existing[student.id].get(item.code)
                if old:
                    if (old.points < 4) != (item.points < 4):
                        audit(db,user,"ENROLMENT",student.id,"BACKLOG_CLEARED" if item.points>=4 else "BACKLOG_OPENED",
                              {"subject":item.code,"current_semester":semester})
                    old.points,old.credits,old.title = item.points,item.credits,item.title
                    old.marks,old.max_marks = item.marks,item.max_marks
                else:
                    db.add(item)
                    if item.points<4:
                        audit(db,user,"ENROLMENT",student.id,"BACKLOG_OPENED",{"subject":item.code,"current_semester":semester})
            audit(db, user, "ENROLMENT", student.id, "SEMESTER_RESULTS_IMPORTED",
                  {"semester": semester, "subjects": [x.code for x in items]})
            notify(db, "STUDENT_UPDATE", f"Semester {semester} results are available in your academic history.",
                   student=student.student_identity_id)
        db.flush()
        from app.services.maintenance import advance
        advance(db,course)
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "Results changed. Preview again before importing.") from None
    return ok_response(dict(count=count, updated=len(pending)))


def own_course(db, user, course):
    c = db.get(Course, course)
    if not c or c.institution_id != user.institution_id:
        raise HTTPException(404, "Course not found.")
    return c


class Rules(BaseModel):
    subjects: list[str] = Field(min_length=1,max_length=100)
    bands: list[tuple[float,float]] = Field(max_length=50)


@router.put("/{course}/{semester}/rules")
def save_rules(course:int, semester:int, data:Rules, user=Depends(registrar), db:Session=Depends(get_db)):
    own_course(db,user,course)
    subjects = sorted(set(x.strip().upper() for x in data.subjects))
    bands = sorted(data.bands, reverse=True)
    if not 1 <= semester <= 12 or any(not x or len(x)>40 for x in subjects):
        raise HTTPException(422,"Enter required subject codes for semester 1–12.")
    if bands and (bands[-1][0]!=0 or bands[-1][1]>=4 or bands[0][1]<4 or
            any(not 0<=a<=100 or not 0<=b<=10 or round(b,2)!=b for a,b in bands)
            or any(a<=c or b<d for (a,b),(c,d) in zip(bands,bands[1:]))):
        raise HTTPException(422,"Use unique percentage thresholds including 0, increasing points from 0 to 10 and both fail and pass bands.")
    others = db.scalars(select(SemesterRule).where(SemesterRule.course_id==course,SemesterRule.semester!=semester))
    if any(set(subjects).intersection(json.loads(r.subjects)) for r in others):
        raise HTTPException(422,"Use distinct subject codes across semesters.")
    current = db.get(SemesterRule,(course,semester))
    if current and current.bands!=json.dumps(bands) and db.scalar(select(CreditEntry.id).join(Enrolment).where(
            Enrolment.course_id==course,CreditEntry.semester==semester,CreditEntry.transferred.is_(False)).limit(1)):
        raise HTTPException(409,"Published results lock the grading scale for this semester.")
    db.merge(SemesterRule(course_id=course,semester=semester,subjects=json.dumps(subjects),bands=json.dumps(bands)))
    audit(db,user,"COURSE",course,"SEMESTER_RULES_UPDATED",data.model_dump() | {"semester":semester})
    db.commit()
    return ok_response(True)


@router.get("/{course}/{semester}/desk")
def desk(course:int, semester:int, user=Depends(registrar), db:Session=Depends(get_db)):
    own_course(db,user,course)
    rule = db.get(SemesterRule,(course,semester))
    batches = db.scalars(select(ResultBatch).where(ResultBatch.course_id==course,ResultBatch.semester==semester,
                         ResultBatch.state.in_(["DRAFT","APPROVED"])).order_by(ResultBatch.id.desc()))
    return ok_response(dict(subjects=json.loads(rule.subjects) if rule else [],bands=json.loads(rule.bands) if rule else [],
        managed=managed(db,course), batches=[dict(id=b.id,state=b.state,count=b.count,created=b.created.isoformat()) for b in batches]))


def owned_batch(db, user, bid):
    batch = db.get(ResultBatch,bid)
    if not batch:
        raise HTTPException(404,"Result batch not found.")
    own_course(db,user,batch.course_id)
    return batch


@router.get("/batches/{bid}")
def details(bid:int,user=Depends(registrar),db:Session=Depends(get_db)):
    batch = owned_batch(db,user,bid)
    return ok_response(json.loads(reveal(batch.payload))["students"])


@router.post("/batches/{bid}/{action}")
def decide(bid:int, action:Literal["approve","discard","publish"],user=Depends(registrar),db:Session=Depends(get_db)):
    batch = owned_batch(db,user,bid)
    expected = {"approve":["DRAFT"],"discard":["DRAFT","APPROVED"],"publish":["APPROVED"]}[action]
    state = {"approve":"APPROVED","discard":"DISCARDED","publish":"PUBLISHED"}[action]
    change = dict(state=state)
    if action=="approve":
        change["approved_by"] = user.id
    if action=="publish":
        change["published_by"] = user.id
    changed = db.execute(update(ResultBatch).where(ResultBatch.id==bid, ResultBatch.state.in_(expected)).values(**change))
    if not changed.rowcount:
        raise HTTPException(409,"Batch status changed. Refresh before continuing.")
    audit(db,user,"RESULT_BATCH",bid,"RESULT_BATCH_"+state,{"count":batch.count})
    if action=="publish":
        data = json.loads(reveal(batch.payload))
        return evaluate(db,user,batch.course_id,batch.semester,data["rows"],data["token"],publish=True)
    db.commit()
    return ok_response(True)


@router.get("/performance/{course}/summary")
def performance(course:int,user=Depends(require_roles("INSTITUTION_ADMIN","AICTE_ADMIN")),db:Session=Depends(get_db)):
    if user.role=="INSTITUTION_ADMIN":
        own_course(db,user,course)
    entries = db.scalars(select(CreditEntry).join(Enrolment).where(
        Enrolment.course_id==course,Enrolment.enrolment_status.in_(["ACTIVE","COMPLETED"])))
    terms = defaultdict(lambda:defaultdict(list))
    subjects = defaultdict(list)
    cumulative = defaultdict(list)
    for row in entries:
        terms[row.semester][row.enrolment_id].append(row)
        subjects[(row.semester,row.code)].append(row)
    def mean(values):
        return round(sum(values)/len(values),2) if values else None
    trend = []
    for term, students in sorted(terms.items()):
        for eid, rows in students.items():
            cumulative[eid].extend(rows)
        trend.append(dict(semester=term,students=len(students),
            sgpa=mean([aggregate(rows)["gpa"] for rows in students.values()]),
            cgpa=mean([aggregate(cumulative[eid])["gpa"] for eid in students]),
            failed=sum(any(r.points<4 for r in rows) for rows in students.values())))
    return ok_response(dict(trend=trend,subjects=[
        dict(semester=t,code=code,title=rows[0].title,attempts=len(rows),
             failed=sum(r.points<4 for r in rows),average=mean([r.points for r in rows]))
        for (t,code),rows in sorted(subjects.items())]))


@router.get("/records/{eid}/pdf")
def academic_pdf(eid:int,semester:int|None=Query(None,ge=1,le=12),
                 user=Depends(get_current_user),db:Session=Depends(get_db)):
    from app.services.credits import ledger
    from app.services.transcript import render_record
    e = db.get(Enrolment,eid)
    if not e or not ((user.role=="STUDENT" and e.student_identity_id==user.student_identity_id) or
                     (user.role=="INSTITUTION_ADMIN" and e.institution_id==user.institution_id) or
                      user.role=="AICTE_ADMIN"):
        raise HTTPException(404,"Record unavailable.")
    grades=ledger(db,e)
    if not any(not semester or x["semester"]==semester for x in grades["entries"]):
        raise HTTPException(404,"No published grades.")
    document = render_record(e,grades,semester)
    audit(db,user,"ENROLMENT",eid,"ACADEMIC_PDF_DOWNLOADED",{"semester":semester})
    db.commit()
    return Response(document,media_type="application/pdf",headers={
        "Cache-Control":"no-store","Content-Disposition":"attachment; filename=academic-record.pdf"})
