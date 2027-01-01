from datetime import date, datetime
from sqlalchemy import ForeignKey, Text, LargeBinary, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base
from app.models.student import utc_now


class Access(Base):
    __tablename__ = "account_access"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    token: Mapped[str | None] = mapped_column(unique=True)
    expires: Mapped[int | None]
    version: Mapped[int] = mapped_column(default=0)
    secret: Mapped[str | None]
    pending: Mapped[str | None]
    recovery: Mapped[str | None]
    last_step: Mapped[int] = mapped_column(default=0)


class ActivationMail(Base):
    __tablename__ = "activation_mail"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    enrolment_id: Mapped[int] = mapped_column(ForeignKey("enrolments.id"))
    due: Mapped[int] = mapped_column(default=0, index=True)
    attempts: Mapped[int] = mapped_column(default=0)
    sealed_code: Mapped[str | None]


class Case(Base):
    __tablename__ = "review_cases"
    __table_args__ = (UniqueConstraint("source", "reference", "institution_id"),)
    id: Mapped[int] = mapped_column(primary_key=True)
    source: Mapped[str]
    reference: Mapped[int]
    institution_id: Mapped[int] = mapped_column(ForeignKey("institutions.id"), index=True)
    title: Mapped[str]
    state: Mapped[str] = mapped_column(index=True)
    updated: Mapped[datetime] = mapped_column(default=utc_now, onupdate=utc_now)


class Reply(Base):
    __tablename__ = "case_messages"
    id: Mapped[int] = mapped_column(primary_key=True)
    case_id: Mapped[int] = mapped_column(ForeignKey("review_cases.id"), index=True)
    actor: Mapped[int] = mapped_column(ForeignKey("users.id"))
    state: Mapped[str]
    body: Mapped[str] = mapped_column(Text)
    created: Mapped[datetime] = mapped_column(default=utc_now)


class Achievement(Base):
    __tablename__ = "academic_achievements"
    id: Mapped[int] = mapped_column(primary_key=True)
    enrolment_id: Mapped[int] = mapped_column(ForeignKey("enrolments.id"), index=True)
    kind: Mapped[str]
    title: Mapped[str]
    semester: Mapped[int]
    awarded: Mapped[date]
    document: Mapped[bytes | None] = mapped_column(LargeBinary, deferred=True)
    attached: Mapped[bool]
    withdrawn: Mapped[bool] = mapped_column(default=False)


class Sharing(Base):
    __tablename__ = "achievement_consent"
    id: Mapped[int] = mapped_column(primary_key=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("student_identities.id"), index=True)
    institution_id: Mapped[int] = mapped_column(ForeignKey("institutions.id"))
    granted: Mapped[bool]
    created: Mapped[datetime] = mapped_column(default=utc_now)


class Schedule(Base):
    __tablename__ = "semester_schedules"
    course_id: Mapped[int] = mapped_column(ForeignKey("courses.id"), primary_key=True)
    first: Mapped[date]
    months: Mapped[int]
    maximum: Mapped[int]
    enabled: Mapped[bool]
    applied: Mapped[int] = mapped_column(default=0)


class Destination(Base):
    __tablename__ = "notice_destinations"
    notice_id: Mapped[int] = mapped_column(ForeignKey("notifications.id"), primary_key=True)
    target: Mapped[str]


class MailReset(Base):
    __tablename__ = "mail_resets"
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), primary_key=True)
    token: Mapped[str] = mapped_column(unique=True)
    expires: Mapped[int]


class Progress(Base):
    __tablename__ = "academic_progress"
    enrolment_id: Mapped[int] = mapped_column(ForeignKey("enrolments.id"), primary_key=True)
    mode: Mapped[str] = mapped_column(default="REGULAR")
    delay: Mapped[int] = mapped_column(default=0, server_default="0")
    backlogs: Mapped[int] = mapped_column(default=0)
    note: Mapped[str] = mapped_column(default="")
    graduated: Mapped[date | None]
    award: Mapped[str | None]
    alumni: Mapped[str | None]
    serial: Mapped[str | None] = mapped_column(unique=True)
    snapshot: Mapped[str | None] = mapped_column(Text)
