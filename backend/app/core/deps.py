"""FastAPI authentication and role-based access control dependencies."""

import time
import secrets
from fastapi import Request, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import SESSION_COOKIE, csrf_token, decode_access_token
from app.models.user import User, LoginSession
from app.models.workflows import Access

bearer_scheme = HTTPBearer(auto_error=False)


def session_user(db: Session, claims: dict) -> User | None:
    session = db.get(LoginSession, claims["jti"])
    if (not session or session.expires <= time.time() or session.expires != claims["exp"]
            or str(session.user_id) != claims["sub"]):
        return None
    user = db.get(User, session.user_id)
    if (not user or not user.is_active or user.role != claims["role"]
            or user.institution_id != claims["institution_id"]):
        return None
    access = db.get(Access, user.id)
    return user if access and access.version == claims["version"] else None


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    challenge = {"WWW-Authenticate":"Bearer"}
    # Never fall back to ambient cookies after an invalid Authorization header.
    cookie_auth = "authorization" not in request.headers
    token = request.cookies.get(SESSION_COOKIE) if cookie_auth else (
        credentials.credentials if credentials else None
    )
    if not token:
        raise HTTPException(401,"Authentication credentials were not provided.",headers=challenge)
    try:
        claims = decode_access_token(token)
    except (jwt.PyJWTError, TypeError, ValueError, OverflowError) as exc:
        raise HTTPException(401,"Invalid or expired authentication token.",headers=challenge) from exc
    if cookie_auth:
        proof = request.headers.get("X-CSRF-Token")
        expected = csrf_token(token)
        if request.method not in {"GET", "HEAD", "OPTIONS"} and not proof:
            raise HTTPException(403, "Missing session protection header.")
        if proof is not None and not secrets.compare_digest(proof.encode(), expected.encode()):
            raise HTTPException(403, "Session changed. Reload the page.", headers={"X-Session-Changed": "1"})
    user = session_user(db, claims)
    if not user:
        raise HTTPException(401,"Please sign in again.",headers=challenge)
    ensure_access(user)
    request.state.jwt_claims = claims
    return user


def require_roles(*allowed_roles: str):
    """Dependency factory enforcing one of the allowed RBAC roles."""

    def _role_guard(current_user: User = Depends(get_current_user)) -> User:
        if current_user.role not in allowed_roles:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail=f"Role '{current_user.role}' is not authorized for this operation.",
            )
        return current_user

    return _role_guard

def ensure_access(user: User):
    if user.role not in ("AICTE_ADMIN", "STUDENT", "INSTITUTION_ADMIN"):
        raise HTTPException(403, "Account role is unavailable.")
    if user.role == "INSTITUTION_ADMIN" and (
        not user.institution or user.institution.approval_status != "APPROVED"
    ):
        raise HTTPException(403, "Institution access is suspended or unavailable.")
