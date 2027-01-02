"""Authentication endpoints."""

from fastapi import Request, Response, APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import get_current_user, ensure_access
from app.core.rate_limit import rate_limit
from app.core.responses import ok_response
from app.core.config import get_settings
from app.core.security import (
    COOKIE_PATH, SESSION_COOKIE, create_access_token, csrf_token, decode_access_token, verify_password,
)
from app.models.institution import Institution
from app.models.user import User, LoginSession
from app.schemas.auth import LoginRequest, UserProfile

router = APIRouter(prefix="/auth", tags=["Authentication"])


def _build_user_profile(db: Session, user: User) -> UserProfile:
    inst_name = None
    inst_status = None
    if user.institution_id:
        inst = db.get(Institution, user.institution_id)
        if inst:
            inst_name = inst.name
            inst_status = inst.approval_status
    return UserProfile(
        id=user.id,
        email=user.email,
        full_name=user.full_name,
        role=user.role,
        institution_id=user.institution_id,
        institution_name=inst_name,
        institution_status=inst_status,
        student_identity_id=user.student_identity_id,
    )


login_limits = [Depends(rate_limit(30, 60, "auth_login"))]


@router.post("/login", dependencies=login_limits)
def login(payload: LoginRequest, request: Request, response: Response, db: Session = Depends(get_db)):
    # Browser sign-in cannot be submitted by a cross-site HTML form.
    if (request.headers.get("sec-fetch-site") == "cross-site" or
            request.headers.get("content-type", "").split(";")[0].strip().lower() != "application/json"):
        raise HTTPException(403, "Sign in from the portal.")
    token, result = authenticate(payload, db)
    response.set_cookie(
        SESSION_COOKIE, token, max_age=result["expires_in"], path=COOKIE_PATH,
        httponly=True, secure=get_settings().ENVIRONMENT == "production" or request.url.scheme == "https",
        samesite="strict",
    )
    response.headers["X-CSRF-Token"] = csrf_token(token)
    return ok_response(result)


@router.post("/token", dependencies=login_limits)
def api_token(payload: LoginRequest, db: Session = Depends(get_db)):
    """Explicit bearer authentication for non-browser integrations."""
    token, result = authenticate(payload, db)
    return ok_response({**result, "access_token": token, "token_type": "bearer"})


def authenticate(payload: LoginRequest, db: Session):
    user = db.execute(select(User).where(User.email == payload.email.lower().strip())).scalar_one_or_none()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Account is deactivated. Contact AICTE administrator.",
        )
    ensure_access(user)
    from app.routers.accounts import verify_factor, account
    access = account(db, user)
    verify_factor(db, access, payload.otp)
    version = access.version
    token = create_access_token(
        version=version,
        subject=str(user.id),
        role=user.role,
        institution_id=user.institution_id,
    )
    claims = decode_access_token(token)
    db.execute(delete(LoginSession).where(LoginSession.expires <= claims["iat"]))
    db.add(LoginSession(jti=claims["jti"],user_id=user.id,expires=claims["exp"]))
    profile = _build_user_profile(db, user)
    db.commit()
    return token, {"expires_in": claims["exp"] - claims["iat"], "user": profile.model_dump()}


@router.post("/logout")
def logout(request: Request, response: Response, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.execute(delete(LoginSession).where(LoginSession.jti==request.state.jwt_claims["jti"],
                                         LoginSession.user_id==user.id))
    db.commit()
    if "authorization" not in request.headers:
        response.delete_cookie(SESSION_COOKIE, path=COOKIE_PATH, httponly=True, samesite="strict",
                               secure=get_settings().ENVIRONMENT == "production" or request.url.scheme == "https")
    return ok_response(True)


@router.get("/me")
def me(request: Request, response: Response, current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if "authorization" not in request.headers:
        response.headers["X-CSRF-Token"] = csrf_token(request.cookies[SESSION_COOKIE])
    return ok_response(_build_user_profile(db, current_user).model_dump())
