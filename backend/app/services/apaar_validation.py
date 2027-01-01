
from dataclasses import dataclass
import re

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
