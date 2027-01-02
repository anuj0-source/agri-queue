"""CSV/Excel bulk student upload processor with partial success and automated reconciliation."""

import csv
from datetime import date, datetime
import io
import json
from typing import Any
import openpyxl
from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.security import hash_apaar_id, mask_apaar_id
from app.models.institution import Course, Institution
from app.models.student import DuplicateFlag, Enrolment, StudentIdentity
from app.models.upload import BulkUploadBatch
from app.models.user import User
from app.services.apaar_validation import validate_apaar_format
from app.services.admissions import admission_changed
from app.services.audit_service import record_audit_event
from app.services.enrolment_service import EnrolmentValidationError, create_enrolment_record

EMAIL = TypeAdapter(EmailStr)

REQUIRED_COLUMNS = {
    "apaar_id",
    "full_name",
    "dob",
    "course_name",
    "branch",
    "academic_year",
    "institution_student_id",
    "admission_year",
    "admission_date",
}


def _parse_bool(raw: Any, default: bool = False) -> bool:
    if raw is None or str(raw).strip() == "":
        return default
    return str(raw).strip().lower() in {"1", "true", "yes", "y"}


def _parse_date(raw: Any, field_name: str) -> date:
    if isinstance(raw, datetime):
        return raw.date()
    if isinstance(raw, date):
        return raw
    text = str(raw or "").strip()
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(text, fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Invalid date format for '{field_name}' (expected YYYY-MM-DD): '{text}'.")


def _extract_rows(filename: str, content: bytes) -> tuple[list[str], list[dict[str, Any]]]:
    lower = filename.lower()
    if lower.endswith(".csv"):
        decoded = content.decode("utf-8-sig")
        reader = csv.DictReader(io.StringIO(decoded))
        if not reader.fieldnames:
            raise ValueError("CSV file has no header row.")
        headers = [h.strip().lower() for h in reader.fieldnames if h is not None]
        rows = []
        for raw_row in reader:
            if None in raw_row:
                raise ValueError("A row has extra fields. Check column headings and commas.")
            normalized = {
                (k.strip().lower() if k else ""): (v.strip() if isinstance(v, str) else v)
                for k, v in raw_row.items()
            }
            if any(str(val or "").strip() != "" for val in normalized.values()):
                rows.append(normalized)
        return headers, rows

    if lower.endswith(".xlsx"):
        from zipfile import BadZipFile
        try:
            wb = openpyxl.load_workbook(io.BytesIO(content), read_only=True, data_only=True)
            try:
                all_rows = list(wb.active.iter_rows(values_only=True)) if wb.active else []
            finally:
                wb.close()
        except (BadZipFile, KeyError, OSError) as exc:
            raise ValueError("Could not read the Excel workbook. Save it as XLSX and retry.") from exc
        if not all_rows:
            raise ValueError("Excel workbook is empty.")
        headers = [str(c).strip().lower() if c is not None else "" for c in all_rows[0]]
        rows = []
        for row_vals in all_rows[1:]:
            row_dict = {
                headers[idx]: (row_vals[idx].strip() if isinstance(row_vals[idx], str) else row_vals[idx])
                for idx in range(min(len(headers), len(row_vals)))
                if headers[idx]
            }
            if any(str(val or "").strip() != "" for val in row_dict.values()):
                rows.append(row_dict)
        return headers, rows

    raise ValueError("Unsupported file format. Only .csv and .xlsx files are accepted.")


def process_bulk_upload(
    db: Session,
    *,
    actor: User,
    institution: Institution,
    filename: str,
    content: bytes,
    prepared=None,
) -> BulkUploadBatch:
    """Parse and reconcile a CSV/XLSX student upload with row-level partial success."""
    headers, rows = prepared or _extract_rows(filename, content)
    missing_cols = sorted(REQUIRED_COLUMNS - set(headers))
    if missing_cols:
        raise ValueError(f"Missing required column(s): {', '.join(missing_cols)}")

    batch = BulkUploadBatch(
        institution_id=institution.id,
        uploaded_by_user_id=actor.id,
        filename=filename,
        total_rows=len(rows),
    )
    db.add(batch)
    db.flush()

    courses = db.execute(
        select(Course).where(Course.institution_id == institution.id)
    ).scalars().all()
    course_map = {
        (c.course_name.strip().lower(), c.branch.strip().lower(), c.academic_year.strip().lower()): c
        for c in courses
    }

    seen_in_file: set[tuple[str, int, str]] = set()
    touched_courses: set[int] = set()
    touched_enrolment_ids: set[int] = set()

    processed_count = 0
    invalid_count = 0
    duplicate_count = 0
    intake_warning_count = 0
    activation_counts = {"queued": 0, "awaiting_setup": 0, "manual": 0, "existing": 0}
    error_report: list[dict[str, Any]] = []

    # Reconciliation counters
    new_students = 0
    updated_records = 0
    unchanged_records = 0
    withdrawn_students = 0
    conflicting_records = 0
    unexpected_status_changes = 0

    for idx, row in enumerate(rows, start=2):
        raw_apaar = str(row.get("apaar_id") or "").strip()
        masked = mask_apaar_id(raw_apaar) if raw_apaar else "MISSING"
        inst_stu_id = str(row.get("institution_student_id") or "").strip()

        try:
            course_key = (
                str(row.get("course_name") or "").strip().lower(),
                str(row.get("branch") or "").strip().lower(),
                str(row.get("academic_year") or "").strip().lower(),
            )
            course = course_map.get(course_key)
            if not course:
                raise EnrolmentValidationError(
                    f"Course '{row.get('course_name')}' / '{row.get('branch')}' for academic year "
                    f"'{row.get('academic_year')}' is not configured for this institution.",
                    code="COURSE_NOT_FOUND",
                )

            dob = _parse_date(row.get("dob"), "dob")
            admission_date = _parse_date(row.get("admission_date"), "admission_date")
            admission_year = int(str(row.get("admission_year") or "").strip())
            current_semester = int(str(row.get("current_semester") or "1").strip() or "1")
            if not 1 <= current_semester <= 12:
                raise ValueError("Semester must be between 1 and 12.")
            full_name = str(row.get("full_name") or "").strip()
            if len(full_name) < 2:
                raise ValueError("Student full_name is required.")
            if not inst_stu_id:
                raise ValueError("institution_student_id is required.")

            enrolment_status = str(row.get("enrolment_status") or "ACTIVE").strip().upper()
            if enrolment_status not in {"ACTIVE", "WITHDRAWN", "COMPLETED", "SUSPENDED"}:
                raise ValueError(f"Invalid enrolment_status '{enrolment_status}'.")

            fmt = validate_apaar_format(raw_apaar)
            if not fmt.is_valid:
                raise EnrolmentValidationError(
                    fmt.error_message or "Invalid APAAR ID.", code="INVALID_APAAR_FORMAT"
                )

            apaar_digest = hash_apaar_id(fmt.normalized_apaar)
            acad_year_clean = str(row.get("academic_year") or "").strip()
            intra_file_key = (apaar_digest, course.id, acad_year_clean.lower())
            if intra_file_key in seen_in_file:
                raise EnrolmentValidationError(
                    f"Duplicate submission inside upload file for APAAR {masked} in {course.course_name} ({course.branch}).",
                    code="DUPLICATE_SUBMISSION",
                )
            seen_in_file.add(intra_file_key)
            touched_courses.add(course.id)

            # Check if this student already exists in DB for (institution, course, academic_year) -> Reconcile!
            existing_identity = db.execute(
                select(StudentIdentity).where(StudentIdentity.apaar_hash == apaar_digest)
            ).scalar_one_or_none()
            existing_enr = (
                db.execute(
                    select(Enrolment).where(
                        Enrolment.student_identity_id == existing_identity.id,
                        Enrolment.institution_id == institution.id,
                        Enrolment.course_id == course.id,
                        Enrolment.academic_year == acad_year_clean,
                    )
                ).scalar_one_or_none()
                if existing_identity
                else None
            )

            if existing_enr is not None and existing_identity is not None:
                if existing_enr.enrolment_status in ("REMOVED", "TRANSFERRED", "PENDING_REVIEW") or existing_enr.validation_status == "REVIEW_REQUIRED":
                    raise ValueError("Archived or pending enrolment cannot be overwritten by upload.")
                if row.get("current_semester") in ("", None):
                    current_semester = existing_enr.current_semester
                from app.services.grading import managed, result_block
                if current_semester != existing_enr.current_semester and (managed(db,existing_enr.course_id) or
                        result_block(db,existing_enr,existing_enr.current_semester)):
                    raise ValueError("Use semester promotion or the repeat workflow for graded students.")
                if row.get("enrolment_status") in ("", None):
                    enrolment_status = existing_enr.enrolment_status
                if enrolment_status=="COMPLETED" and existing_enr.enrolment_status!="COMPLETED":
                    raise ValueError("Complete graduation through Student history.")
                touched_enrolment_ids.add(existing_enr.id)
                name_conflict = existing_enr.submitted_name.strip().lower() != full_name.lower()
                dob_conflict = existing_enr.submitted_dob != dob
                if name_conflict or dob_conflict:
                    conflicting_records += 1
                    existing_enr.validation_status = "FLAGGED_MISMATCH"
                    existing_enr.mismatch_notes = (
                        f"Reconciliation conflict: upload submitted '{full_name}' ({dob}) vs stored "
                        f"'{existing_enr.submitted_name}' ({existing_enr.submitted_dob})."
                    )
                    db.add(
                        DuplicateFlag(
                            apaar_hash=existing_identity.apaar_hash,
                            masked_apaar=existing_identity.masked_apaar,
                            flag_type="IDENTITY_CONFLICT",
                            primary_enrolment_id=existing_enr.id,
                            conflicting_enrolment_id=existing_enr.id,
                            severity="HIGH",
                            reason=existing_enr.mismatch_notes,
                            investigation_status="OPEN",
                        )
                    )
                    error_report.append(
                        {
                            "row_number": idx,
                            "masked_apaar": masked,
                            "institution_student_id": inst_stu_id,
                            "severity": "WARNING",
                            "code": "RECONCILIATION_CONFLICT",
                            "message": existing_enr.mismatch_notes,
                        }
                    )
                    continue

                if existing_enr.progress and (existing_enr.progress.serial or existing_enr.progress.mode != "REGULAR"):
                    if enrolment_status != existing_enr.enrolment_status or current_semester != existing_enr.current_semester:
                        raise ValueError("Review the academic hold or issued certificate in Student history first.")
                adm_cat = str(row.get("admission_category") or existing_enr.admission_category).strip().upper()
                seat_cat = str(row.get("seat_category") or existing_enr.seat_category).strip().upper()
                category_changed = existing_enr.seat_category != seat_cat
                flags = {}
                for key, category in (("is_nri", "NRI"), ("is_oci", "OCI"), ("is_foreign_national", "FN"),
                                      ("is_supernumerary", "SUPERNUMERARY")):
                    default = getattr(existing_enr, key) if not category_changed else seat_cat == category
                    flags[key] = _parse_bool(row.get(key), default) if row.get(key) not in (None, "") else default
                flags["is_supernumerary"] = seat_cat != "REGULAR" or any(flags.values())
                seat_changed = any(getattr(existing_enr, k) != v for k, v in flags.items())
                changed = (
                    seat_changed or
                    existing_enr.enrolment_status != enrolment_status
                    or existing_enr.current_semester != current_semester
                    or existing_enr.admission_category != adm_cat
                    or existing_enr.seat_category != seat_cat
                )
                if not changed:
                    unchanged_records += 1
                    processed_count += 1
                    continue

                prev_state = {
                    "enrolment_status": existing_enr.enrolment_status,
                    "current_semester": existing_enr.current_semester,
                }
                if existing_enr.enrolment_status in {"WITHDRAWN", "COMPLETED"} and enrolment_status == "ACTIVE":
                    unexpected_status_changes += 1
                    error_report.append(
                        {
                            "row_number": idx,
                            "masked_apaar": masked,
                            "institution_student_id": inst_stu_id,
                            "severity": "WARNING",
                            "code": "UNEXPECTED_STATUS_CHANGE",
                            "message": f"Status reverted from {existing_enr.enrolment_status} to ACTIVE during reconciliation.",
                        }
                    )
                if existing_enr.enrolment_status != "WITHDRAWN" and enrolment_status == "WITHDRAWN":
                    withdrawn_students += 1

                existing_enr.enrolment_status = enrolment_status
                existing_enr.current_semester = current_semester
                existing_enr.admission_category = adm_cat
                existing_enr.seat_category = seat_cat
                for key, value in flags.items():
                    setattr(existing_enr, key, value)
                existing_enr.batch_id = batch.id
                stats = admission_changed(db, existing_enr, previous=prev_state["enrolment_status"],
                                          seat_changed=category_changed or seat_changed)
                if existing_enr.enrolment_status == "ACTIVE" and stats["potential_excess"]:
                    intake_warning_count += 1
                updated_records += 1
                processed_count += 1

                record_audit_event(
                    db,
                    actor_user_id=actor.id,
                    actor_role=actor.role,
                    entity_type="ENROLMENT",
                    entity_id=existing_enr.id,
                    action="ENROLMENT_RECONCILED",
                    reason=f"Reconciled from bulk upload '{filename}'.",
                    previous_value=prev_state,
                    new_value={
                        "enrolment_status": existing_enr.enrolment_status,
                        "current_semester": current_semester,
                    },
                )
                continue

            address = str(row.get("email") or "").strip()
            try:
                email = EMAIL.validate_python(address) if address else None
            except ValidationError:
                raise EnrolmentValidationError("Invalid student email address.", code="INVALID_EMAIL") from None

            # New enrolment record
            with db.begin_nested():
                outcome = create_enrolment_record(
                    db,
                    actor=actor,
                    institution=institution,
                    course=course,
                    apaar_id=raw_apaar,
                    full_name=full_name,
                    dob=dob,
                    gender=str(row.get("gender") or "").strip() or None,
                    contact_info=str(row.get("contact_info") or "").strip() or None,
                    institution_student_id=inst_stu_id,
                    academic_year=acad_year_clean,
                    admission_year=admission_year,
                    current_semester=current_semester,
                    enrolment_status=enrolment_status,
                    admission_date=admission_date,
                    admission_category=str(row.get("admission_category") or "GENERAL").strip(),
                    seat_category=str(row.get("seat_category") or "REGULAR").strip(),
                    is_supernumerary=_parse_bool(row.get("is_supernumerary"), False),
                    is_nri=_parse_bool(row.get("is_nri"), False),
                    is_oci=_parse_bool(row.get("is_oci"), False),
                    is_foreign_national=_parse_bool(row.get("is_foreign_national"), False),
                    batch_id=batch.id,
                    email=email,
                )

            activation_counts[outcome.activation_email] += 1
            touched_enrolment_ids.add(outcome.enrolment.id)
            new_students += 1
            processed_count += 1
            if outcome.duplicate_flags_created > 0:
                duplicate_count += 1
                error_report.append(
                    {
                        "row_number": idx,
                        "masked_apaar": masked,
                        "institution_student_id": inst_stu_id,
                        "severity": "WARNING",
                        "code": "DUPLICATE_FLAGGED",
                        "message": "Duplicate or inconsistent admission. Additional enrolments require review.",
                    }
                )
            if outcome.intake_warning:
                intake_warning_count += 1
                error_report.append(
                    {
                        "row_number": idx,
                        "masked_apaar": masked,
                        "institution_student_id": inst_stu_id,
                        "severity": "WARNING",
                        "code": "INTAKE_EXCESS_WARNING",
                        "message": (
                            f"Actual enrolment ({outcome.intake_summary['actual_enrolment']}) exceeds "
                            f"permitted seats ({outcome.intake_summary['total_permitted_seats']})."
                        ),
                    }
                )

        except EnrolmentValidationError as exc:
            if exc.code == "DUPLICATE_SUBMISSION":
                duplicate_count += 1
            else:
                invalid_count += 1
            error_report.append(
                {
                    "row_number": idx,
                    "masked_apaar": masked,
                    "institution_student_id": inst_stu_id,
                    "severity": "ERROR",
                    "code": exc.code,
                    "message": str(exc),
                }
            )
        except Exception as exc:
            invalid_count += 1
            error_report.append(
                {
                    "row_number": idx,
                    "masked_apaar": masked,
                    "institution_student_id": inst_stu_id,
                    "severity": "ERROR",
                    "code": "ROW_PARSE_ERROR",
                    "message": str(exc),
                }
            )

    missing_from_batch = 0
    if touched_courses:
        existing_course_active = db.execute(
            select(Enrolment.id).where(
                Enrolment.course_id.in_(list(touched_courses)),
                Enrolment.enrolment_status == "ACTIVE",
            )
        ).scalars().all()
        missing_from_batch = sum(1 for eid in existing_course_active if eid not in touched_enrolment_ids)

    reconciliation_summary = {
        "new_students": new_students,
        "updated_records": updated_records,
        "unchanged_records": unchanged_records,
        "withdrawn_students": withdrawn_students,
        "conflicting_records": conflicting_records,
        "unexpected_status_changes": unexpected_status_changes,
        "missing_from_batch": missing_from_batch,
    }

    batch.processed_count = processed_count
    batch.invalid_count = invalid_count
    batch.duplicate_count = duplicate_count
    batch.intake_warning_count = intake_warning_count
    batch.error_report_json = json.dumps(error_report)
    batch.reconciliation_summary_json = json.dumps(reconciliation_summary)
    batch.summary_json = json.dumps(
        {
            "total_uploaded": len(rows),
            "activation_emails": activation_counts,
            "successfully_processed": processed_count,
            "invalid_records": invalid_count,
            "duplicate_records": duplicate_count,
            "intake_warnings": intake_warning_count,
        }
    )

    record_audit_event(
        db,
        actor_user_id=actor.id,
        actor_role=actor.role,
        entity_type="BULK_UPLOAD_BATCH",
        entity_id=batch.id,
        action="BULK_UPLOAD_PROCESSED",
        reason=f"Processed & reconciled bulk upload '{filename}' ({processed_count}/{len(rows)} records).",
        new_value={
            "filename": filename,
            "total_rows": len(rows),
            "processed_count": processed_count,
            "reconciliation": reconciliation_summary,
        },
    )
    db.flush()
    return batch
