"""FastAPI authentication and role-based access control dependencies."""

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
import jwt
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.security import decode_access_token
from app.models.user import User

bearer_scheme = HTTPBearer(auto_error=False)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> User:
    """Authenticate the current user from a Bearer JWT token."""
    if not credentials or not credentials.credentials:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication credentials were not provided.",
        )
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = int(payload.get("sub", ""))
    except (jwt.PyJWTError, ValueError) as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired authentication token.",
        ) from exc

    user = db.get(User, user_id)
    if not user or not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="User account is inactive or does not exist.",
        )
    from app.models.workflows import Access
    access = db.get(Access, user.id)
    if payload.get("version", 0) != (access.version if access else 0):
        raise HTTPException(401, "Please sign in again.")
    ensure_access(user)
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
