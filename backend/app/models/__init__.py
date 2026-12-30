"""Export all SQLAlchemy models for metadata registration."""

from app.models.audit import AuditEvent
from app.models.institution import Course, Institution
from app.models.intelligence import AnomalyRecord
from app.models.student import DuplicateFlag, Enrolment, StudentIdentity, VerificationLog
from app.models.upload import BulkUploadBatch
from app.models.user import User
from app.models.wallet import CorrectionRequest, VerificationToken, VerifierAccessLog

__all__ = [
    "AnomalyRecord",
    "AuditEvent",
    "BulkUploadBatch",
    "CorrectionRequest",
    "Course",
    "DuplicateFlag",
    "Enrolment",
    "Institution",
    "StudentIdentity",
    "User",
    "VerificationLog",
    "VerificationToken",
    "VerifierAccessLog",
]
