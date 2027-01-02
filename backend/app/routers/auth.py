"""Authentication endpoints."""

from fastapi import Request, APIRouter, Depends, HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import get_current_user, ensure_access
from app.core.rate_limit import rate_limit
from app.core.responses import ok_response
from app.core.security import create_access_token, decode_access_token, verify_password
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


@router.post("/login", dependencies=[Depends(rate_limit(30, 60, "auth_login"))])
def login(payload: LoginRequest, db: Session = Depends(get_db)):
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
    return ok_response(
        {
            "access_token": token,
            "token_type": "bearer",
            "expires_in": claims["exp"]-claims["iat"],
            "user": profile.model_dump(),
        }
    )


@router.post("/logout")
def logout(request: Request, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    db.execute(delete(LoginSession).where(LoginSession.jti==request.state.jwt_claims["jti"],
                                         LoginSession.user_id==user.id))
    db.commit()
    return ok_response(True)


@router.get("/me")
def me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ok_response(_build_user_profile(db, current_user).model_dump())
