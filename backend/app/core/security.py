"""Security utilities: password hashing, JWT tokens, and APAAR privacy helpers."""

from datetime import datetime, timedelta, timezone
import hashlib
import hmac
import secrets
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


SESSION_COOKIE = "vidya_setu_session"
COOKIE_PATH = "/api/v1"


def csrf_token(token: str) -> str:
    """Bind a readable CSRF proof to this exact HttpOnly session."""
    return hashlib.sha256(token.encode("ascii")).hexdigest()


ISSUER = "vidya-setu"
AUDIENCE = "vidya-setu-api"
# Local installs without a configured key expire all sessions on process restart.
_SIGNING_KEY = settings.JWT_SIGNING_KEY or (
    settings.SECRET_KEY if settings.ENVIRONMENT == "production" else secrets.token_urlsafe(48)
)


def create_access_token(subject: str, role: str, institution_id: int | None = None, version: int = 0) -> str:
    now = datetime.now(timezone.utc)
    payload = {
        "iss": ISSUER, "aud": AUDIENCE, "jti": secrets.token_hex(16), "token_use": "access",
        "sub": subject, "version": version, "role": role, "institution_id": institution_id,
        "iat": int(now.timestamp()),
        "exp": int((now + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)).timestamp()),
    }
    return jwt.encode(payload, _SIGNING_KEY, algorithm=settings.JWT_ALGORITHM)


def decode_access_token(token: str) -> dict:
    claims = jwt.decode(token, _SIGNING_KEY, algorithms=[settings.JWT_ALGORITHM],
        issuer=ISSUER, audience=AUDIENCE, options={
            "strict_aud": True,
            "require": ["iss","aud","sub","jti","iat","exp","version","role","token_use"],
        })
    if (claims["token_use"] != "access" or "institution_id" not in claims
            or not isinstance(claims["sub"],str) or not claims["sub"].isascii()
            or not claims["sub"].isdecimal() or not 0 < int(claims["sub"]) <= 2**63-1
            or not isinstance(claims["jti"],str) or len(claims["jti"]) != 32
            or any(type(claims[k]) is not int for k in ("iat","exp","version"))
            or claims["exp"] <= claims["iat"]):
        raise jwt.InvalidTokenError("Invalid access token claims")
    return claims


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
