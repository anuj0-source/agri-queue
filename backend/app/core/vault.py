import base64
import hashlib
from cryptography.fernet import Fernet
from sqlalchemy import String, text, inspect
from sqlalchemy.types import TypeDecorator
from app.core.config import get_settings


def vault():
    settings = get_settings()
    if settings.DATA_KEY:
        return Fernet(settings.DATA_KEY.encode())
    if settings.ENVIRONMENT not in ("development", "test"):
        raise RuntimeError("Set VIDYA_SETU_DATA_KEY to a persistent Fernet key.")
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(("local-data:" + settings.SECRET_KEY).encode()).digest()))


def seal(value):
    return vault().encrypt(value.encode()).decode()


def reveal(value):
    return vault().decrypt(value.encode()).decode()


class ProtectedID(TypeDecorator):
    impl = String(255)
    cache_ok = True

    def process_bind_param(self, value, dialect):
        return seal(value)

    def process_result_value(self, value, dialect):
        return reveal(value)


def protect_existing(engine):
    vault()
    with engine.begin() as conn:
        if engine.dialect.name == "postgresql":
            cols = inspect(conn).get_columns("student_identities")
            if any(c["name"] == "apaar_id" and c["type"].length == 12 for c in cols):
                conn.execute(text("ALTER TABLE student_identities ALTER COLUMN apaar_id TYPE VARCHAR(255)"))
        sample = conn.scalar(text("select apaar_id from student_identities where length(apaar_id)>12 limit 1"))
        if sample:
            reveal(sample)
        while True:
            rows = conn.execute(text("select id, apaar_id from student_identities where length(apaar_id)=12 limit 500")).all()
            if not rows:
                break
            conn.execute(text("update student_identities set apaar_id=:v where id=:id"),
                         [{"id": row.id, "v": seal(row.apaar_id)} for row in rows])
