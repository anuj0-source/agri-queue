"""Student, enrolment, APAAR validation, and duplicate flag schemas."""

from datetime import date, datetime
from typing import Literal
from pydantic import BaseModel, Field, EmailStr


class EnrolmentCreate(BaseModel):
    apaar_id: str = Field(min_length=1, max_length=32)
    full_name: str = Field(min_length=2, max_length=200)
    dob: date
    gender: str | None = Field(default=None, max_length=24)
    email: EmailStr | None = None
    contact_info: str | None = Field(default=None, max_length=100)
    course_id: int
    institution_student_id: str = Field(min_length=1, max_length=64)
    academic_year: str = Field(min_length=4, max_length=16)
    admission_year: int = Field(ge=2000, le=2035)
    current_semester: int = Field(default=1, ge=1, le=12)
    enrolment_status: Literal["ACTIVE", "WITHDRAWN", "COMPLETED", "SUSPENDED"] = "ACTIVE"
    admission_date: date
    admission_category: str = Field(default="GENERAL", max_length=32)
    seat_category: str = Field(default="REGULAR", max_length=32)
    is_supernumerary: bool = False
    is_nri: bool = False
    is_oci: bool = False
    is_foreign_national: bool = False


class EnrolmentStatusUpdate(BaseModel):
    course_id: int | None = None
    institution_student_id: str | None = Field(default=None, min_length=1, max_length=64)
    admission_category: str | None = Field(default=None, min_length=1, max_length=32)
    seat_category: Literal["REGULAR","SUPERNUMERARY","NRI","OCI","FN"] | None = None
    gender: str | None = Field(default=None, max_length=24)
    enrolment_status: Literal["ACTIVE", "WITHDRAWN", "COMPLETED", "SUSPENDED", "REMOVED"] | None = None
    current_semester: int | None = Field(default=None, ge=1, le=12)
    full_name: str | None = Field(default=None, min_length=2, max_length=200)
    dob: date | None = None
    reason: str = Field(min_length=3, max_length=500)


class DuplicateResolutionRequest(BaseModel):
    request_clarification: bool = False
    investigation_status: Literal["UNDER_REVIEW", "RESOLVED_VALID", "CONFIRMED_DUPLICATE"]
    investigator_notes: str = Field(min_length=3, max_length=1000)


class ApaarFormatRequest(BaseModel):
    apaar_id: str
