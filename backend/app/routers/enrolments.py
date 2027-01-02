"""Student enrolment, single entry, status updates, and CSV/Excel bulk upload endpoints."""

from datetime import datetime, timezone
import csv
import io
import json
from typing import Literal
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel, Field
from sqlalchemy import func, select, or_
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.core.database import get_db
from app.core.deps import require_roles
from app.core.responses import ok_response
from app.models.institution import Course, Institution
from app.models.student import Enrolment, StudentIdentity, DuplicateFlag
from app.models.upload import BulkUploadBatch
from app.models.user import User
from app.models.wallet import CorrectionRequest
from app.schemas.student import EnrolmentCreate, EnrolmentStatusUpdate
from app.services.admissions import admission_changed, notify
from app.services.corrections import parse_correction_dob
from app.services.audit_service import record_audit_event
from app.services.bulk_upload_service import process_bulk_upload, _extract_rows
from app.services.enrolment_service import (
    EnrolmentValidationError,
    create_enrolment_record,
    serialize_enrolment,
)

router = APIRouter(prefix="/enrolments", tags=["Student Enrolments"])


def _resolve_target_institution(
    db: Session, current_user: User, requested_institution_id: int | None
) -> Institution:
    if current_user.role == "INSTITUTION_ADMIN":
        if requested_institution_id and requested_institution_id != current_user.institution_id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Institutions can only manage their own student records.",
            )
        inst_id = current_user.institution_id
    else:
        inst_id = requested_institution_id

    if not inst_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="institution_id is required.",
        )
    inst = db.get(Institution, inst_id)
    if not inst:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Institution not found.")
    return inst


@router.get("")
def list_enrolments(
    institution_id: int | None = Query(default=None),
    course_id: int | None = Query(default=None),
    enrolment_status: str | None = Query(default=None),
    validation_status: str | None = Query(default=None),
    search: str | None = Query(default=None),
    record_id: int | None = None,
    dashboard: bool = False,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=25, ge=1, le=100),
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(Enrolment, StudentIdentity, Institution, Course)
        .join(StudentIdentity, Enrolment.student_identity_id == StudentIdentity.id)
        .join(Institution, Enrolment.institution_id == Institution.id)
        .join(Course, Enrolment.course_id == Course.id)
    )

    if current_user.role == "INSTITUTION_ADMIN":
        stmt = stmt.where(Enrolment.institution_id == current_user.institution_id)
    elif institution_id:
        stmt = stmt.where(Enrolment.institution_id == institution_id)

    if record_id:
        stmt = stmt.where(Enrolment.id==record_id)
    if course_id:
        stmt = stmt.where(Enrolment.course_id == course_id)
    from sqlalchemy import literal_column
    pending = or_(Enrolment.enrolment_status == literal_column("'PENDING_REVIEW'"),
                  (Enrolment.enrolment_status == literal_column("'ACTIVE'")) &
                  (Enrolment.validation_status == literal_column("'REVIEW_REQUIRED'")))
    if enrolment_status:
        stmt = stmt.where(pending if enrolment_status == "REVIEW" else Enrolment.enrolment_status == enrolment_status.upper())
    if validation_status:
        stmt = stmt.where(Enrolment.validation_status == validation_status.upper())
    if search:
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            Institution.name.ilike(pattern) | Course.branch.ilike(pattern) | Course.course_name.ilike(pattern)
            | Enrolment.academic_year.ilike(pattern) | Enrolment.submitted_name.ilike(pattern)
            | Enrolment.institution_student_id.ilike(pattern)
            | StudentIdentity.masked_apaar.ilike(pattern)
        )

    if dashboard:
        recent = stmt.with_only_columns(Enrolment.id).order_by(Enrolment.admission_date.desc(),Enrolment.id.desc()).limit(5)
        relevant = or_(Enrolment.id.in_(recent),
                       Enrolment.id.in_(select(DuplicateFlag.primary_enrolment_id)),
                       Enrolment.id.in_(select(DuplicateFlag.conflicting_enrolment_id)))
        if current_user.role == "INSTITUTION_ADMIN":
            relevant = or_(relevant, pending)
        rows = db.execute(stmt.where(relevant)).all()
        return ok_response([serialize_enrolment(*r) for r in rows])

    # Page narrow IDs before fetching personal data, courses and institutions.
    ids = stmt.with_only_columns(Enrolment.id) if search else select(Enrolment.id).where(stmt.whereclause if stmt.whereclause is not None else True)
    total = db.scalar(select(func.count()).select_from(ids.subquery()))
    ordering = (pending.desc(),Enrolment.created_at.desc(),Enrolment.id.desc())
    page_ids = ids.order_by(*ordering).offset((page-1)*page_size).limit(page_size)
    rows = db.execute(stmt.where(Enrolment.id.in_(page_ids)).order_by(*ordering)).all()
    items = [serialize_enrolment(e, s, i, c) for e, s, i, c in rows]
    return ok_response(items, meta={"total": total, "page": page, "page_size": page_size})


@router.post("", status_code=status.HTTP_201_CREATED)
def add_single_enrolment(
    payload: EnrolmentCreate,
    institution_id: int | None = Query(default=None),
    current_user: User = Depends(require_roles("INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    inst = _resolve_target_institution(db, current_user, institution_id)
    course = db.get(Course, payload.course_id)
    if not course or course.institution_id != inst.id:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Course not found for this institution.",
        )

    try:
        outcome = create_enrolment_record(
            db,
            actor=current_user,
            institution=inst,
            course=course,
            apaar_id=payload.apaar_id,
            full_name=payload.full_name,
            dob=payload.dob,
            gender=payload.gender,
            contact_info=payload.contact_info,
            email=payload.email,
            institution_student_id=payload.institution_student_id,
            academic_year=payload.academic_year,
            admission_year=payload.admission_year,
            current_semester=payload.current_semester,
            enrolment_status=payload.enrolment_status,
            admission_date=payload.admission_date,
            admission_category=payload.admission_category,
            seat_category=payload.seat_category,
            is_supernumerary=payload.is_supernumerary,
            is_nri=payload.is_nri,
            is_oci=payload.is_oci,
            is_foreign_national=payload.is_foreign_national,
        )
        db.commit()
    except EnrolmentValidationError as exc:
        db.rollback()
        http_code = (
            status.HTTP_409_CONFLICT
            if exc.code == "DUPLICATE_SUBMISSION"
            else status.HTTP_422_UNPROCESSABLE_ENTITY
        )
        raise HTTPException(status_code=http_code, detail=str(exc)) from exc

    return ok_response(
        {
            "enrolment": serialize_enrolment(outcome.enrolment, outcome.identity, inst, course),
            "duplicate_flags_created": outcome.duplicate_flags_created,
            "intake_warning": outcome.intake_warning,
            "intake_summary": outcome.intake_summary,
            "activation_email": outcome.activation_email,
        }
    )


def move_course(db, e, course):
    if not course or course.institution_id != e.institution_id or course.academic_year != e.academic_year:
        raise HTTPException(422, "Choose a course at this institution in the same academic year.")
    if db.scalar(select(Enrolment.id).where(Enrolment.course_id == course.id,
            Enrolment.student_identity_id == e.student_identity_id, Enrolment.id != e.id)):
        raise HTTPException(409, "This student already has an admission in the selected course.")
    e.course = course
    e.course_id = course.id


@router.patch("/{enrolment_id}")
def update_enrolment(
    enrolment_id: int,
    payload: EnrolmentStatusUpdate,
    current_user: User = Depends(require_roles("INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    enrolment = db.get(Enrolment, enrolment_id)
    if not enrolment:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Enrolment record not found.")

    if current_user.role == "INSTITUTION_ADMIN" and enrolment.institution_id != current_user.institution_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Institutions cannot modify another institution's student records.",
        )

    prev = {
        "course_id": enrolment.course_id, "seat_category": enrolment.seat_category,
        "admission_category": enrolment.admission_category, "institution_student_id": enrolment.institution_student_id,
        "enrolment_status": enrolment.enrolment_status,
        "current_semester": enrolment.current_semester,
        "submitted_name": enrolment.submitted_name,
        "submitted_dob": enrolment.submitted_dob.isoformat(),
    }

    if enrolment.enrolment_status in ("REMOVED","TRANSFERRED"):
        raise HTTPException(409, "Archived records cannot be changed.")
    if (enrolment.enrolment_status == "PENDING_REVIEW" or enrolment.validation_status == "REVIEW_REQUIRED") and payload.enrolment_status != "REMOVED":
        raise HTTPException(409, "Allow or decline the additional course first.")
    if payload.enrolment_status == "COMPLETED" and enrolment.enrolment_status != "COMPLETED":
        raise HTTPException(409,"Complete graduation through Student history.")
    if enrolment.progress:
        if enrolment.progress.serial and ((payload.enrolment_status or "COMPLETED") != "COMPLETED" or
                payload.current_semester not in (None,enrolment.current_semester) or
                payload.course_id not in (None,enrolment.course_id)):
            raise HTTPException(409, "Revoke the certificate before changing graduation status.")
        if enrolment.progress.mode != "REGULAR" and (payload.enrolment_status == "COMPLETED" or
                payload.current_semester not in (None, enrolment.current_semester)):
            raise HTTPException(409, "Resolve the academic hold in Student history first.")
    if payload.enrolment_status is not None:
        enrolment.enrolment_status = payload.enrolment_status
    if payload.current_semester is not None:
        from app.services.grading import managed, result_block
        if payload.current_semester != enrolment.current_semester and (managed(db,enrolment.course_id) or
                result_block(db,enrolment,enrolment.current_semester)):
            raise HTTPException(409,"Use semester promotion or the repeat workflow for graded students.")
        enrolment.current_semester = payload.current_semester
    if payload.full_name is not None:
        enrolment.submitted_name = payload.full_name.strip()
    if payload.dob is not None:
        enrolment.submitted_dob = payload.dob

    if payload.course_id is not None and payload.course_id != enrolment.course_id:
        move_course(db, enrolment, db.get(Course,payload.course_id))
    if payload.institution_student_id is not None:
        roll = payload.institution_student_id.strip()
        if not roll or (roll != enrolment.institution_student_id and db.scalar(select(Enrolment.id).where(
                Enrolment.institution_id == enrolment.institution_id, Enrolment.institution_student_id == roll))):
            raise HTTPException(409, "Student ID must be unique within the institution.")
        enrolment.institution_student_id = roll
    if payload.dob and payload.dob >= enrolment.admission_date:
        raise HTTPException(422, "Birth date must precede admission.")
    if payload.full_name is not None and len(payload.full_name.strip()) < 2:
        raise HTTPException(422, "Enter a valid student name.")
    if payload.gender is not None:
        enrolment.student_identity.gender = payload.gender.strip()

    if payload.admission_category:
        enrolment.admission_category = payload.admission_category.strip()
    if payload.seat_category and payload.seat_category != enrolment.seat_category:
        enrolment.seat_category = payload.seat_category
        enrolment.is_supernumerary = payload.seat_category != "REGULAR"
        enrolment.is_nri = payload.seat_category == "NRI"
        enrolment.is_oci = payload.seat_category == "OCI"
        enrolment.is_foreign_national = payload.seat_category == "FN"
    if enrolment.enrolment_status=="REMOVED":
        for request in db.scalars(select(CorrectionRequest).where(CorrectionRequest.enrolment_id==enrolment.id,
                                      CorrectionRequest.status=="OPEN")):
            request.status = "REJECTED"
            request.reviewer_notes = "Admission archived."
            request.reviewed_at = datetime.now(timezone.utc)
            request.reviewed_by_user_id = current_user.id
    admission_changed(db, enrolment, previous=prev["enrolment_status"],
                      seat_changed=prev["course_id"] != enrolment.course_id or prev["seat_category"] != enrolment.seat_category)
    new_val = {
        "course_id": enrolment.course_id, "seat_category": enrolment.seat_category,
        "admission_category": enrolment.admission_category, "institution_student_id": enrolment.institution_student_id,
        "enrolment_status": enrolment.enrolment_status,
        "current_semester": enrolment.current_semester,
        "submitted_name": enrolment.submitted_name,
        "submitted_dob": enrolment.submitted_dob.isoformat(),
    }

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="ENROLMENT",
        entity_id=enrolment.id,
        action="ENROLMENT_UPDATED",
        reason=payload.reason,
        previous_value=prev,
        new_value=new_val,
    )
    db.commit()

    identity = db.get(StudentIdentity, enrolment.student_identity_id)
    inst = db.get(Institution, enrolment.institution_id)
    course = db.get(Course, enrolment.course_id)
    return ok_response(serialize_enrolment(enrolment, identity, inst, course))


@router.get("/template")
def download_csv_template():
    """Return a sample CSV upload template with all supported columns."""
    output = io.StringIO()
    writer = csv.writer(output)
    writer.writerow(
        [
            "apaar_id",
            "full_name",
            "dob",
            "gender",
            "email",
            "institution_student_id",
            "course_name",
            "branch",
            "academic_year",
            "admission_year",
            "current_semester",
            "admission_date",
            "admission_category",
            "seat_category",
            "is_supernumerary",
            "is_nri",
            "is_oci",
            "is_foreign_national",
        ]
    )
    writer.writerow(
        [
            "100000000001",
            "Aarav Sharma",
            "2005-04-15",
            "Male",
            "student@example.com",
            "INST-2026-001",
            "B.Tech",
            "Computer Science & Engineering",
            "2026-27",
            "2026",
            "1",
            "2026-08-01",
            "GENERAL",
            "REGULAR",
            "false",
            "false",
            "false",
            "false",
        ]
    )
    return PlainTextResponse(
        content=output.getvalue(),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=vidya_setu_bulk_template.csv"},
    )


@router.post("/bulk-upload")
async def bulk_upload_students(
    file: UploadFile = File(...),
    mode: Literal["direct","preview","confirm"] = Form("direct"),
    changes: str = Form("{}"),
    institution_id: int | None = Query(default=None),
    current_user: User = Depends(require_roles("INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    inst = _resolve_target_institution(db, current_user, institution_id)
    if inst.approval_status == "SUSPENDED":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Suspended institutions cannot upload student records.",
        )

    settings = get_settings()
    content = await file.read()
    if len(content) == 0:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Uploaded file is empty.")
    if len(content) > settings.MAX_BULK_UPLOAD_BYTES:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"File exceeds maximum allowed size ({settings.MAX_BULK_UPLOAD_BYTES // (1024 * 1024)} MB).",
        )

    try:
        prepared = None
        if mode != "direct":
            headers, original = _extract_rows(file.filename or "upload.csv", content)
            if len(headers) != len(set(headers)) or not all(headers):
                raise ValueError("Each column must have a unique, non-empty heading.")
            edits = json.loads(changes)
            if not isinstance(edits,dict):
                raise ValueError("Invalid corrections.")
            if edits.keys() - {str(i) for i in range(2,len(original)+2)}:
                raise ValueError("Correction refers to an unknown row.")
            rows, numbers = [], []
            for number,row in enumerate(original,2):
                patch = edits.get(str(number),{})
                if patch is None:
                    continue
                if not isinstance(patch,dict) or any(k not in headers or not isinstance(v,str) for k,v in patch.items()):
                    raise ValueError("Invalid corrected fields.")
                rows.append({**row, **{k:v.strip() for k,v in patch.items()}})
                numbers.append(number)
            if not rows:
                raise ValueError("Include at least one admission.")
            prepared = headers,rows
        batch = process_bulk_upload(
            db,
            actor=current_user,
            institution=inst,
            filename=file.filename or "upload.csv",
            content=content, prepared=prepared,
        )
        if prepared:
            errors = json.loads(batch.error_report_json)
            for issue in errors:
                issue["row_number"] = numbers[issue["row_number"]-2]
            if mode == "preview":
                from app.core.security import mask_apaar_id
                values = []
                for number,row in zip(numbers,rows):
                    fields = {k: v.date().isoformat() if isinstance(v, datetime)
                              else str(v if v is not None else "") for k,v in row.items()}
                    fields["apaar_id"] = mask_apaar_id(fields.get("apaar_id",""))
                    values.append(dict(number=number,fields=fields))
                result = dict(rows=values,issues=errors,headers=headers,
                              reconciliation=json.loads(batch.reconciliation_summary_json))
                # Discard the whole simulation, including audit entries and invitation jobs.
                db.rollback()
                return ok_response(result)
            if any(e["severity"]=="ERROR" or e["code"]=="RECONCILIATION_CONFLICT" for e in errors):
                raise ValueError("Records need correction. Refresh the preview before importing.")
            batch.error_report_json = json.dumps(errors)
        db.commit()
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    return ok_response(
        {
            "batch_id": batch.id,
            "filename": batch.filename,
            "summary": json.loads(batch.summary_json),
            "reconciliation": json.loads(batch.reconciliation_summary_json),
            "errors": json.loads(batch.error_report_json),
        }
    )


@router.get("/batches")
def list_upload_batches(
    institution_id: int | None = Query(default=None),
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    stmt = select(BulkUploadBatch)
    if current_user.role == "INSTITUTION_ADMIN":
        stmt = stmt.where(BulkUploadBatch.institution_id == current_user.institution_id)
    elif institution_id:
        stmt = stmt.where(BulkUploadBatch.institution_id == institution_id)

    batches = db.execute(stmt.order_by(BulkUploadBatch.created_at.desc()).limit(50)).scalars().all()
    return ok_response(
        [
            {
                "id": b.id,
                "institution_id": b.institution_id,
                "filename": b.filename,
                "total_rows": b.total_rows,
                "processed_count": b.processed_count,
                "invalid_count": b.invalid_count,
                "duplicate_count": b.duplicate_count,
                "intake_warning_count": b.intake_warning_count,
                "reconciliation": json.loads(b.reconciliation_summary_json),
                "created_at": b.created_at.isoformat(),
            }
            for b in batches
        ]
    )


@router.get("/batches/{batch_id}/errors")
def download_batch_errors(
    batch_id: int,
    format: str = Query(default="json"),
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    batch = db.get(BulkUploadBatch, batch_id)
    if not batch:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Upload batch not found.")
    if current_user.role == "INSTITUTION_ADMIN" and batch.institution_id != current_user.institution_id:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Access denied.")

    errors = json.loads(batch.error_report_json)
    if format.lower() == "csv":
        out = io.StringIO()
        writer = csv.DictWriter(
            out,
            fieldnames=["row_number", "masked_apaar", "institution_student_id", "severity", "code", "message"],
        )
        writer.writeheader()
        for err in errors:
            writer.writerow(err)
        return PlainTextResponse(
            content=out.getvalue(),
            media_type="text/csv",
            headers={"Content-Disposition": f"attachment; filename=batch_{batch_id}_errors.csv"},
        )
    return ok_response({"batch_id": batch_id, "filename": batch.filename, "errors": errors})


class CorrectionReviewRequest(BaseModel):
    decision: Literal["APPROVED", "REJECTED"]
    reviewer_notes: str = Field(min_length=3, max_length=500)


@router.get("/corrections")
def list_correction_requests(
    status_filter: str | None = Query(default=None),
    current_user: User = Depends(require_roles("AICTE_ADMIN", "INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    stmt = (
        select(CorrectionRequest, Enrolment, StudentIdentity, Institution)
        .join(Enrolment, CorrectionRequest.enrolment_id == Enrolment.id)
        .join(StudentIdentity, CorrectionRequest.student_identity_id == StudentIdentity.id)
        .join(Institution, Enrolment.institution_id == Institution.id)
        .order_by(CorrectionRequest.created_at.desc())
    )
    if current_user.role == "INSTITUTION_ADMIN":
        stmt = stmt.where(Enrolment.institution_id == current_user.institution_id)
    if status_filter:
        stmt = stmt.where(CorrectionRequest.status == status_filter.upper())

    rows = db.execute(stmt).all()
    return ok_response(
        [
            {
                "id": cr.id,
                "enrolment_id": enr.id,
                "masked_apaar": ident.masked_apaar,
                "student_name": enr.submitted_name,
                "institution_id": inst.id,
                "institution_name": inst.name,
                "requested_field": cr.requested_field,
                "requested_value": cr.requested_value,
                "notes": cr.notes,
                "status": cr.status,
                "reviewer_notes": cr.reviewer_notes,
                "created_at": cr.created_at.isoformat(),
            }
            for cr, enr, ident, inst in rows
        ]
    )


@router.patch("/corrections/{correction_id}")
def review_correction_request(
    correction_id: int,
    payload: CorrectionReviewRequest,
    current_user: User = Depends(require_roles("INSTITUTION_ADMIN")),
    db: Session = Depends(get_db),
):
    cr = db.scalar(select(CorrectionRequest).where(CorrectionRequest.id==correction_id).with_for_update())
    if not cr:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Correction request not found.")

    enrolment = db.get(Enrolment, cr.enrolment_id)
    identity = db.get(StudentIdentity, cr.student_identity_id)
    if not enrolment or not identity:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Linked enrolment not found.")

    if current_user.role == "INSTITUTION_ADMIN" and enrolment.institution_id != current_user.institution_id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Cannot review correction requests outside your institution.",
        )

    if enrolment.enrolment_status == "REMOVED":
        raise HTTPException(409, "This enrolment has been archived.")
    if cr.status != "OPEN":
        raise HTTPException(409, "This request has already been reviewed.")
    prev = {"course_id": enrolment.course_id, "status": cr.status, "submitted_name": enrolment.submitted_name}
    if payload.decision == "APPROVED":
        if cr.requested_field == "full_name":
            enrolment.submitted_name = cr.requested_value.strip()
            identity.full_name = cr.requested_value.strip()
        elif cr.requested_field == "dob":
            parsed_dob = parse_correction_dob(cr.requested_value)
            if parsed_dob >= enrolment.admission_date:
                raise HTTPException(422, "Birth date must precede admission.")
            enrolment.submitted_dob = parsed_dob
            identity.dob = parsed_dob
        elif cr.requested_field == "branch":
            options = db.scalars(select(Course).where(Course.institution_id == enrolment.institution_id,
                Course.academic_year == enrolment.academic_year, Course.course_name == enrolment.course.course_name,
                func.lower(Course.branch) == cr.requested_value.strip().lower())).all()
            if len(options) != 1:
                raise HTTPException(422, "Choose the exact branch name from this programme and academic year.")
            move_course(db,enrolment,options[0])
            admission_changed(db,enrolment,previous=enrolment.enrolment_status,seat_changed=True)
        else:
            raise HTTPException(422, "Unsupported correction.")
        if cr.requested_field in ("dob", "full_name"):
            student_account = db.scalar(select(User).where(User.student_identity_id == identity.id))
            if student_account:
                student_account.full_name = identity.full_name
        notify(db,"SYNC","")
    notify(db,"SYNC","",institution=enrolment.institution_id)
    notify(db, "CORRECTION", f"Correction request {payload.decision.lower()}.", student=identity.id,target=f"correction:{enrolment.id}")
    cr.status = payload.decision
    cr.reviewer_notes = payload.reviewer_notes.strip()
    cr.reviewed_by_user_id = current_user.id
    cr.reviewed_at = datetime.now(timezone.utc)

    record_audit_event(
        db,
        actor_user_id=current_user.id,
        actor_role=current_user.role,
        entity_type="ENROLMENT",
        entity_id=enrolment.id,
        action=f"CORRECTION_REQUEST_{payload.decision}",
        reason=payload.reviewer_notes.strip(),
        previous_value=prev,
        new_value={
            "correction_id": cr.id,
            "requested_field": cr.requested_field,
            "requested_value": cr.requested_value,
            "decision": payload.decision,
        },
    )
    db.commit()
    return ok_response(
        {
            "id": cr.id,
            "status": cr.status,
            "reviewer_notes": cr.reviewer_notes,
        }
    )
