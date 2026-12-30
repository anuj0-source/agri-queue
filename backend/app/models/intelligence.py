"""Anomaly detection record model for Phase 3 Intelligence."""

from datetime import datetime, timezone
from sqlalchemy import DateTime, ForeignKey, Integer, String, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class AnomalyRecord(Base):
    """Explainable admission or enrolment anomaly flagged for human investigation."""

    __tablename__ = "anomalies"
    __table_args__ = (
        UniqueConstraint("fingerprint", name="uq_anomaly_fingerprint"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    fingerprint: Mapped[str] = mapped_column(String(128), nullable=False, index=True)
    institution_id: Mapped[int] = mapped_column(
        Integer, ForeignKey("institutions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    category: Mapped[str] = mapped_column(String(64), index=True, nullable=False)
    severity: Mapped[str] = mapped_column(String(16), index=True, nullable=False)  # LOW, MEDIUM, HIGH, CRITICAL
    affected_records_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    reason: Mapped[str] = mapped_column(Text, nullable=False)
    evidence_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    recommended_investigation: Mapped[str] = mapped_column(Text, nullable=False)
    investigation_status: Mapped[str] = mapped_column(
        String(32), default="OPEN", index=True, nullable=False
    )  # OPEN, UNDER_REVIEW, DISMISSED_EXPLAINED, ESCALATED
    reviewer_notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    reviewed_by_user_id: Mapped[int | None] = mapped_column(
        Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )
    detected_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utc_now, nullable=False)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), default=utc_now, onupdate=utc_now, nullable=False
    )
