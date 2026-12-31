"""Synthetic reference data."""
from datetime import date
from sqlalchemy import String
from sqlalchemy.orm import Mapped, mapped_column
from app.core.database import Base



class SandboxIdentity(Base):
    __tablename__ = "sandbox_identities"

    apaar_id: Mapped[str] = mapped_column(String(12), primary_key=True)
    name: Mapped[str]
    dob: Mapped[date]
