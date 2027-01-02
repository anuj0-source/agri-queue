"""Application configuration for VIDYA-SETU."""

from typing import Literal
from pydantic import Field
from functools import lru_cache
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Environment-driven settings with safe development defaults."""

    model_config = SettingsConfigDict(
        env_prefix="VIDYA_SETU_",
        env_file=Path(__file__).resolve().parents[2] / ".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "VIDYA-SETU"
    APP_VERSION: str = "1.0.0-mvp"
    ENVIRONMENT: str = "development"
    DATABASE_URL: str = "sqlite:///./vidya_setu.db"
    SECRET_KEY: str = "dev-only-vidya-setu-secret-key-replace-in-prod"
    DATA_KEY: str = ""
    JWT_ALGORITHM: Literal["HS256"] = "HS256"
    JWT_SIGNING_KEY: str = ""
    ACCESS_TOKEN_EXPIRE_MINUTES: int = Field(default=480, ge=1, le=1440)
    SMTP_HOST: str = ""
    SMTP_PORT: int = 587
    SMTP_USERNAME: str = ""
    SMTP_PASSWORD: str = ""
    SMTP_FROM: str = ""
    SMTP_SSL: bool = False  # False uses mandatory STARTTLS
    PORTAL_URL: str = ""
    RESULT_MODEL: str = "qwen2.5:3b"
    OCR_DATA: str = ""

    def validate_deployment(self):
        if self.JWT_SIGNING_KEY and (len(self.JWT_SIGNING_KEY.encode()) < 32 or
                                     self.JWT_SIGNING_KEY in (self.DATA_KEY,self.SECRET_KEY)):
            raise RuntimeError("Use a distinct JWT signing key with at least 32 bytes.")
        if self.ENVIRONMENT in ("development","test"):
            return
        from urllib.parse import urlsplit
        from cryptography.fernet import Fernet
        if self.ENVIRONMENT != "production":
            raise RuntimeError("Unknown deployment environment.")
        if not self.DATABASE_URL.startswith("postgresql+psycopg://") or "change-me-in-production" in self.DATABASE_URL:
            raise RuntimeError("Configure the production PostgreSQL database.")
        if len(self.SECRET_KEY) < 32 or self.SECRET_KEY.startswith(("dev-only","replace-with-")) or self.SECRET_KEY == self.DATA_KEY:
            raise RuntimeError("Configure distinct private signing and data keys.")
        try:
            Fernet(self.DATA_KEY.encode())
        except (ValueError, TypeError):
            raise RuntimeError("A valid persistent Fernet data key is required.") from None
        origin = urlsplit(self.PORTAL_URL)
        if origin.scheme != "https" or not origin.hostname or origin.username or origin.hostname in ("localhost","127.0.0.1"):
            raise RuntimeError("Configure a public HTTPS portal URL.")
        if not self.mail_ready:
            raise RuntimeError("Configure activation and recovery email delivery.")

    @property
    def mail_ready(self) -> bool:
        return bool(self.SMTP_HOST and self.SMTP_FROM and
                    bool(self.SMTP_USERNAME) == bool(self.SMTP_PASSWORD))

    MAX_BULK_UPLOAD_BYTES: int = 5 * 1024 * 1024  # 5 MB
    CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
