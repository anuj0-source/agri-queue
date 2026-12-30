"""4-level APAAR ID validation engine."""

from dataclasses import dataclass
from datetime import date, datetime, timezone
import json
import re
from sqlalchemy.orm import Session
from app.core.config import get_settings
from app.integrations.apaar_provider import APAARVerificationResult, get_apaar_provider
from app.models.student import StudentIdentity, VerificationLog

_APAAR_REGEX = re.compile(r"^[0-9]{12}$")


@dataclass(frozen=True)
class FormatValidationResult:
    is_valid: bool
    normalized_apaar: str
    error_message: str | None
    authenticity_disclaimer: str = (
        "Format validation confirms 12-digit syntax only; it does not establish official authenticity."
    )


def validate_apaar_format(raw_apaar: str | None) -> FormatValidationResult:
    """Level 1: Validate that APAAR ID is present and consists of exactly 12 numeric digits."""
    if raw_apaar is None or not str(raw_apaar).strip():
        return FormatValidationResult(
            is_valid=False,
            normalized_apaar="",
            error_message="APAAR ID is required.",
        )
    cleaned = str(raw_apaar).strip()
    if any(ch.isalpha() for ch in cleaned):
        return FormatValidationResult(
            is_valid=False,
            normalized_apaar=cleaned,
            error_message="APAAR ID must not contain alphabetic characters.",
        )
    if not cleaned.isdigit():
        return FormatValidationResult(
            is_valid=False,
            normalized_apaar=cleaned,
            error_message="APAAR ID must contain only numeric digits without spaces or special characters.",
        )
    if not _APAAR_REGEX.match(cleaned):
        return FormatValidationResult(
            is_valid=False,
            normalized_apaar=cleaned,
            error_message=f"APAAR ID must contain exactly 12 digits (received {len(cleaned)}).",
        )
    return FormatValidationResult(
        is_valid=True,
        normalized_apaar=cleaned,
        error_message=None,
    )


def run_provider_verification(
    db: Session,
    identity: StudentIdentity,
    submitted_name: str,
    submitted_dob: date,
) -> APAARVerificationResult:
    """Level 3 & 4: Invoke configured APAAR verification provider and log the attempt."""
    settings = get_settings()
    provider = get_apaar_provider(
        db=db,
        mode=settings.APAAR_PROVIDER_MODE,
        base_url=settings.APAAR_API_BASE_URL,
        api_key=settings.APAAR_API_KEY,
        verify_path=settings.APAAR_API_VERIFY_PATH,
        client_id=settings.APAAR_API_CLIENT_ID,
        timeout_seconds=settings.APAAR_API_TIMEOUT_SECONDS,
        max_retries=settings.APAAR_API_MAX_RETRIES,
    )
    result = provider.verify_identity(identity.apaar_id, submitted_name, submitted_dob)

    identity.apaar_verification_status = result.recommended_status
    identity.verification_source = result.verification_source
    if result.recommended_status == "VERIFIED_OFFICIAL":
        identity.verified_at = datetime.now(timezone.utc)
    elif result.recommended_status == "MISMATCH_FLAGGED":
        identity.verified_at = None

    log_entry = VerificationLog(
        student_identity_id=identity.id,
        provider_name=result.provider_name,
        is_mock=result.is_mock,
        outcome=result.outcome,
        details_json=json.dumps(
            {
                "message": result.message,
                "recommended_status": result.recommended_status,
                "verification_source": result.verification_source,
                "is_mock": result.is_mock,
            }
        ),
    )
    db.add(log_entry)
    db.flush()
    return result
