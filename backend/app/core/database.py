"""SQLAlchemy database engine and session management."""

from collections.abc import Generator
from sqlalchemy import create_engine, event, inspect
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker
from app.core.config import get_settings

settings = get_settings()

connect_args = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(
    settings.DATABASE_URL,
    connect_args=connect_args,
    future=True,
    pool_pre_ping=True,
    hide_parameters=True,
)

if settings.DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record):
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine, future=True)


class Base(DeclarativeBase):
    """Declarative base for all VIDYA-SETU models."""


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def upgrade_progress(bind):
    """Upgrade databases created before individual semester offsets were added."""
    with bind.begin() as conn:
        if conn.dialect.name == "sqlite":
            conn.exec_driver_sql("BEGIN IMMEDIATE")
            if any(c["name"] == "delay" for c in inspect(conn).get_columns("academic_progress")):
                return
            conn.exec_driver_sql("ALTER TABLE academic_progress ADD COLUMN delay INTEGER NOT NULL DEFAULT 0")
        elif conn.dialect.name == "postgresql":
            conn.exec_driver_sql("ALTER TABLE academic_progress ADD COLUMN IF NOT EXISTS delay INTEGER NOT NULL DEFAULT 0")


def upgrade_marks(bind):
    with bind.begin() as conn:
        if conn.dialect.name == "sqlite":
            conn.exec_driver_sql("BEGIN IMMEDIATE")
        columns = {col["name"] for col in inspect(conn).get_columns("credit_entries")}
        guard = "IF NOT EXISTS " if conn.dialect.name == "postgresql" else ""
        for name in ("marks", "max_marks"):
            if name not in columns:
                conn.exec_driver_sql(f"ALTER TABLE credit_entries ADD COLUMN {guard}{name} FLOAT")


def prepare_indexes(bind):
    # Explicit DDL also covers existing databases. SQLite cannot reflect expression indexes.
    with bind.begin() as conn:
        for ddl in (
            "ix_recent_admission ON enrolments (admission_date, id)",
            "ix_intake_counts ON enrolments (enrolment_status, course_id, is_supernumerary, is_nri, is_oci, is_foreign_national)",
            "ix_student_scope ON enrolments (student_identity_id, enrolment_status)",
            "ix_review_recent ON enrolments (((enrolment_status='PENDING_REVIEW') OR "
            "(enrolment_status='ACTIVE' AND validation_status='REVIEW_REQUIRED')), created_at, id)",
        ):
            conn.exec_driver_sql("CREATE INDEX IF NOT EXISTS " + ddl)
