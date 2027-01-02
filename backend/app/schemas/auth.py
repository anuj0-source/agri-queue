"""Authentication request and response schemas."""

from pydantic import BaseModel, EmailStr, Field


class LoginRequest(BaseModel):
    otp: str = ""
    email: EmailStr
    password: str = Field(min_length=6, max_length=128)


class UserProfile(BaseModel):
    id: int
    email: str
    full_name: str
    role: str
    institution_id: int | None = None
    institution_name: str | None = None
    institution_status: str | None = None
    student_identity_id: int | None = None


class LoginResponse(BaseModel):
    expires_in: int
    user: UserProfile


class TokenResponse(LoginResponse):
    access_token: str
    token_type: str = "bearer"
