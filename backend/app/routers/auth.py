"""Authentication endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session
from app.core.database import get_db
from app.core.deps import get_current_user, ensure_access
from app.core.rate_limit import rate_limit
from app.core.responses import ok_response
from app.core.security import create_access_token, verify_password
from app.models.institution import Institution
from app.models.user import User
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
    db.commit()
    token = create_access_token(
        version=version,
        subject=str(user.id),
        role=user.role,
        institution_id=user.institution_id,
    )
    profile = _build_user_profile(db, user)
    return ok_response(
        {
            "access_token": token,
            "token_type": "bearer",
            "user": profile.model_dump(),
        }
    )


@router.get("/me")
def me(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    return ok_response(_build_user_profile(db, current_user).model_dump())
