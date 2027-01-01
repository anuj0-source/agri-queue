"""Security utilities: password hashing, JWT tokens, and APAAR privacy helpers."""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import bcrypt
import jwt
from app.core.config import get_settings

settings = get_settings()


def hash_password(plain_password: str) -> str:
    """Hash a plaintext password using bcrypt."""
    salt = bcrypt.gensalt()
    return bcrypt.hashpw(plain_password.encode("utf-8"), salt).decode("utf-8")


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verify a plaintext password against a stored bcrypt hash."""
    try:
        return bcrypt.checkpw(
            plain_password.encode("utf-8"),
            hashed_password.encode("utf-8"),
        )
    except ValueError:
        return False


def create_access_token(subject: str, role: str, institution_id: int | None = None, version: int = 0) -> str:
    """Create a signed JWT access token."""
    now = datetime.now(timezone.utc)
    payload = {
        "sub": subject, "version": version,
        "role": role,
        "institution_id": institution_id,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)).timestamp()),
    }
    return jwt.encode(payload, settings.SECRET_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    """Decode and validate a JWT access token."""
    return jwt.decode(token, settings.SECRET_KEY, algorithms=[settings.JWT_ALGORITHM])


def mask_apaar_id(apaar_id: str | None) -> str:
    """Mask an APAAR ID so only the trailing 4 digits are visible."""
    if not apaar_id:
        return "XXXXXXXXXXXX"
    cleaned = apaar_id.strip()
    if len(cleaned) <= 4:
        return "X" * len(cleaned)
    return ("X" * (len(cleaned) - 4)) + cleaned[-4:]


def hash_apaar_id(apaar_id: str) -> str:
    """Compute a deterministic HMAC-SHA256 digest of an APAAR ID for safe indexing/flagging."""
    return hmac.new(
        settings.SECRET_KEY.encode("utf-8"),
        apaar_id.strip().encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()
