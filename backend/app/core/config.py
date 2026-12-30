"""Application configuration for VIDYA-SETU."""

from functools import lru_cache
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Environment-driven settings with safe development defaults."""

    model_config = SettingsConfigDict(
        env_prefix="VIDYA_SETU_",
        env_file=".env",
        extra="ignore",
    )

    APP_NAME: str = "VIDYA-SETU"
    APP_VERSION: str = "1.0.0-mvp"
    ENVIRONMENT: str = "development"
    DATABASE_URL: str = "sqlite:///./vidya_setu.db"
    SECRET_KEY: str = "dev-only-vidya-setu-secret-key-replace-in-prod"
    JWT_ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 480
    APAAR_PROVIDER_MODE: str = "mock"  # "mock" or "official"
    APAAR_API_BASE_URL: str = ""
    APAAR_API_VERIFY_PATH: str = "/verify"
    APAAR_API_KEY: str = ""
    APAAR_API_CLIENT_ID: str = ""
    APAAR_API_TIMEOUT_SECONDS: float = 8.0
    APAAR_API_MAX_RETRIES: int = 2
    MAX_BULK_UPLOAD_BYTES: int = 5 * 1024 * 1024  # 5 MB
    CORS_ORIGINS: list[str] = ["http://localhost:5173", "http://127.0.0.1:5173"]


@lru_cache
def get_settings() -> Settings:
    return Settings()
