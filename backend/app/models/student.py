"""Student identity, enrolment, and duplicate detection models."""

from datetime import date, datetime, timezone
from sqlalchemy import Boolean, Date, DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.core.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class StudentIdentity(Base):
    """Canonical APAAR-keyed student academic identity record."""

    __tablename__ = "student_identities"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    apaar_id: Mapped[str] = mapped_column(String(12), unique=True, index=True, nullable=False)
    apaar_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    masked_apaar: Mapped[str] = mapped_column(String(16), nullable=False)
    full_name: Mapped[str] = mapped_column(String(200), nullable=False)
    dob: Mapped[date] = mapped_column(Date, nullable=False)
    gender: Mapped[str | None] = mapped_column(String(24), nullable=True)
    contact_info: Mapped[str | None] = mapped_column(String(100), nullable=True)
    apaar_verification_status: Mapped[str] = mapped_column(
        String(40), default="PENDING_VERIFICATION", index=True, nullable=False
    )  # PENDING_VERIFICATION, VERIFIED_OFFICIAL, MISMATCH_FLAGGED
    verification_source: Mapped[str] = mapped_column(
        String(64), default="UNVERIFIED", nullable=False
    )
    verified_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )

    enrolments = relationship("Enrolment", back_populates="student_identity")
    verification_logs = relationship(
        "VerificationLog", back_populates="student_identity", cascade="all, delete-orphan"
    )


class Enrolment(Base):
    """Institution-specific student enrolment tied to a canonical StudentIdentity."""

    __tablename__ = "enrolments"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_identity_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("student_identities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    institution_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    course_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("courses.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    institution_student_id: Mapped[str] = mapped_column(String(64), nullable=False, index=True)
    academic_year: Mapped[str] = mapped_column(String(16), nullable=False, index=True)
    admission_year: Mapped[int] = mapped_column(Integer, nullable=False, index=True)
    current_semester: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    enrolment_status: Mapped[str] = mapped_column(
        String(32), default="ACTIVE", index=True, nullable=False
    )  # ACTIVE, WITHDRAWN, COMPLETED, SUSPENDED
    admission_date: Mapped[date] = mapped_column(Date, nullable=False)
    admission_category: Mapped[str] = mapped_column(String(32), default="GENERAL", nullable=False)
    seat_category: Mapped[str] = mapped_column(String(32), default="REGULAR", nullable=False)
    is_supernumerary: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_nri: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_oci: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    is_foreign_national: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)

    # Preserved submission fields for Level 4 consistency checks
    submitted_name: Mapped[str] = mapped_column(String(200), nullable=False)
    submitted_dob: Mapped[date] = mapped_column(Date, nullable=False)

    validation_status: Mapped[str] = mapped_column(
        String(40), default="VALID", index=True, nullable=False
    )  # VALID, WARNING_INTAKE_EXCESS, WARNING_DUPLICATE, FLAGGED_MISMATCH
    mismatch_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    batch_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("bulk_upload_batches.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )

    student_identity = relationship("StudentIdentity", back_populates="enrolments")
    institution = relationship("Institution", back_populates="enrolments")
    course = relationship("Course", back_populates="enrolments")


class DuplicateFlag(Base):
    """Intra-institution, cross-institution, or identity conflict alert for review."""

    __tablename__ = "duplicate_flags"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    apaar_hash: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    masked_apaar: Mapped[str] = mapped_column(String(16), nullable=False)
    flag_type: Mapped[str] = mapped_column(
        String(32), index=True, nullable=False
    )  # INTRA_INSTITUTION, CROSS_INSTITUTION, IDENTITY_CONFLICT
    primary_enrolment_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("enrolments.id", ondelete="CASCADE"), nullable=False
    )
    conflicting_enrolment_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("enrolments.id", ondelete="CASCADE"), nullable=False
    )
    severity: Mapped[str] = mapped_column(String(16), default="HIGH", nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    investigation_status: Mapped[str] = mapped_column(
        String(32), default="OPEN", index=True, nullable=False
    )  # OPEN, UNDER_REVIEW, RESOLVED_VALID, CONFIRMED_DUPLICATE
    investigator_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    resolved_by_user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )

    primary_enrolment = relationship("Enrolment", foreign_keys=[primary_enrolment_id])
    conflicting_enrolment = relationship("Enrolment", foreign_keys=[conflicting_enrolment_id])


class VerificationLog(Base):
    """Audit trail of Level 3 APAAR verification attempts across providers."""

    __tablename__ = "verification_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_identity_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("student_identities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    provider_name: Mapped[str] = mapped_column(String(64), nullable=False)
    is_mock: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    outcome: Mapped[str] = mapped_column(String(48), nullable=False)
    details_json: Mapped[str] = mapped_column(Text, nullable=False)
    attempted_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)

    student_identity = relationship("StudentIdentity", back_populates="verification_logs")
