"""Student Academic Identity Wallet, QR verification token, and correction models."""

from datetime import datetime, timezone
from sqlalchemy import DateTime, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class VerificationToken(Base):
    """Opaque consent-scoped token used in student verification QR codes."""

    __tablename__ = "verification_tokens"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_identity_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("student_identities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    token_hash: Mapped[str] = mapped_column(String(64), unique=True, index=True, nullable=False)
    token_preview: Mapped[str] = mapped_column(String(16), nullable=False)
    audience: Mapped[str] = mapped_column(String(32), default="EMPLOYER", nullable=False)
    consented_fields_json: Mapped[str] = mapped_column(Text, nullable=False)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
    revoked_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class VerifierAccessLog(Base):
    """Transparent audit trail of external verifications against a student's token."""

    __tablename__ = "verifier_access_logs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    token_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("verification_tokens.id", ondelete="CASCADE"), nullable=False, index=True
    )
    verifier_label: Mapped[str] = mapped_column(String(120), default="External Verifier", nullable=False)
    accessed_fields_json: Mapped[str] = mapped_column(Text, nullable=False)
    accessed_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)


class CorrectionRequest(Base):
    """Student-submitted request to correct inaccurate institutional records."""

    __tablename__ = "correction_requests"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    student_identity_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("student_identities.id", ondelete="CASCADE"), nullable=False, index=True
    )
    enrolment_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("enrolments.id", ondelete="CASCADE"), nullable=False
    )
    requested_field: Mapped[str] = mapped_column(String(64), nullable=False)
    requested_value: Mapped[str] = mapped_column(String(255), nullable=False)
    notes: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), default="OPEN", nullable=False)
    reviewer_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by_user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
