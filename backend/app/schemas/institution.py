"""Institution and course schemas."""

from datetime import datetime
from typing import Literal
from pydantic import BaseModel, EmailStr, Field


class InstitutionCreate(BaseModel):
    aicte_code: str = Field(min_length=3, max_length=64)
    aicte_approval_ref: str = Field(min_length=3, max_length=128)
    name: str = Field(min_length=3, max_length=255)
    institution_type: str = Field(min_length=2, max_length=100)
    state: str = Field(min_length=2, max_length=100)
    district: str = Field(min_length=2, max_length=100)
    address: str = Field(min_length=5, max_length=500)
    contact_email: EmailStr
    contact_phone: str = Field(min_length=7, max_length=32)
    approval_status: Literal["PENDING", "APPROVED", "SUSPENDED"] = "APPROVED"
    admin_email: EmailStr | None = None
    admin_name: str | None = None
    admin_password: str | None = Field(default=None, min_length=8, max_length=128)


class InstitutionUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=3, max_length=255)
    institution_type: str | None = None
    state: str | None = None
    district: str | None = None
    address: str | None = None
    contact_email: EmailStr | None = None
    contact_phone: str | None = None


class InstitutionStatusUpdate(BaseModel):
    approval_status: Literal["PENDING", "APPROVED", "SUSPENDED", "REMOVED"]
    reason: str = Field(min_length=3, max_length=500)


class InstitutionOut(BaseModel):
    id: int
    aicte_code: str
    aicte_approval_ref: str
    name: str
    institution_type: str
    state: str
    district: str
    address: str
    contact_email: str
    contact_phone: str
    approval_status: str
    created_at: datetime
    updated_at: datetime

    model_config = {"from_attributes": True}


class CourseCreate(BaseModel):
    course_name: str = Field(min_length=2, max_length=120)
    branch: str = Field(min_length=2, max_length=150)
    degree_level: str = Field(default="UG", max_length=50)
    academic_year: str = Field(min_length=4, max_length=16)
    approved_intake: int = Field(ge=1, le=5000)
    permitted_supernumerary: int = Field(default=0, ge=0, le=1000)
    approval_conditions: str | None = None


class CourseUpdate(BaseModel):
    approved_intake: int | None = Field(default=None, ge=1, le=5000)
    permitted_supernumerary: int | None = Field(default=None, ge=0, le=1000)
    approval_conditions: str | None = None


class CourseOut(BaseModel):
    id: int
    institution_id: int
    course_name: str
    branch: str
    degree_level: str
    academic_year: str
    approved_intake: int
    permitted_supernumerary: int
    approval_conditions: str | None
    created_at: datetime

    model_config = {"from_attributes": True}
