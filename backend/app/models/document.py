"""Synthetic reference data and enrolment-specific document reviews."""
from datetime import date, datetime
from sqlalchemy import ForeignKey, JSON, LargeBinary, String
from sqlalchemy.orm import Mapped, mapped_column, deferred
from app.core.database import Base
from app.models.student import utc_now


class SandboxIdentity(Base):
    __tablename__ = "sandbox_identities"

    apaar_id: Mapped[str] = mapped_column(String(12), primary_key=True)
    name: Mapped[str]
    dob: Mapped[date]


class CardReview(Base):
    __tablename__ = "card_reviews"

    id: Mapped[int] = mapped_column(primary_key=True)
    enrolment_id: Mapped[int] = mapped_column(ForeignKey("enrolments.id"), unique=True)
    version: Mapped[int] = mapped_column(default=1)
    __mapper_args__ = {"version_id_col": version}
    checks: Mapped[dict] = mapped_column(JSON)
    snapshot: Mapped[str] = mapped_column(String(64))
    status: Mapped[str]
    preview: Mapped[bytes | None] = deferred(mapped_column(LargeBinary))
    submitted_at: Mapped[datetime] = mapped_column(default=utc_now)
    reviewer_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    reviewed_at: Mapped[datetime | None]
    reason: Mapped[str | None]
