"""Institution and course intake models."""

from datetime import datetime, timezone
from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Institution(Base):
    """AICTE-approved or candidate institution registered on VIDYA-SETU."""

    __tablename__ = "institutions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    aicte_code: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    aicte_approval_ref: Mapped[str] = mapped_column(String(128), nullable=False)
    name: Mapped[str] = mapped_column(String(255), index=True, nullable=False)
    institution_type: Mapped[str] = mapped_column(String(100), nullable=False)
    state: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    district: Mapped[str] = mapped_column(String(100), index=True, nullable=False)
    address: Mapped[str] = mapped_column(Text, nullable=False)
    contact_email: Mapped[str] = mapped_column(String(255), nullable=False)
    contact_phone: Mapped[str] = mapped_column(String(32), nullable=False)
    approval_status: Mapped[str] = mapped_column(
        String(32), default="PENDING", index=True, nullable=False
    )  # PENDING, APPROVED, SUSPENDED
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )

    administrators = relationship("User", back_populates="institution")
    courses = relationship("Course", back_populates="institution", cascade="all, delete-orphan")
    enrolments = relationship("Enrolment", back_populates="institution")


class Course(Base):
    """Approved course and intake configuration for an institution and academic year."""

    __tablename__ = "courses"
    __table_args__ = (
        UniqueConstraint(
            "institution_id",
            "course_name",
            "branch",
            "academic_year",
            name="uq_course_inst_name_branch_year",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    institution_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    course_name: Mapped[str] = mapped_column(String(120), nullable=False)
    branch: Mapped[str] = mapped_column(String(150), nullable=False)
    degree_level: Mapped[str] = mapped_column(String(50), default="UG", nullable=False)
    academic_year: Mapped[str] = mapped_column(String(16), index=True, nullable=False)  # e.g. 2026-27
    approved_intake: Mapped[int] = mapped_column(Integer, nullable=False)
    permitted_supernumerary: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    approval_conditions: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )

    institution = relationship("Institution", back_populates="courses")
    enrolments = relationship("Enrolment", back_populates="course")
