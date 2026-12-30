"""APAAR / ABC verification provider abstraction, development mock, and official HTTP gateway client.

IMPORTANT:
- Official government APAAR / ABC APIs (e.g. via API Setu / DigiLocker) require formal
  institutional onboarding and authorized credentials.
- Never hardcode or invent official API endpoints, credentials, or response schemas.
- Never represent mock verification responses as official government verification.
- When official integration is unavailable or unconfigured, identities remain PENDING_VERIFICATION.
"""

from dataclasses import dataclass
from datetime import date, datetime
import time
from typing import Any, Protocol
from urllib.parse import urlparse
import httpx
from sqlalchemy.orm import Session
from app.models.document import SandboxIdentity


@dataclass(frozen=True)
class APAARVerificationResult:
    provider_name: str
    is_mock: bool
    outcome: str  # MOCK_SANDBOX_MATCH, MOCK_NO_SANDBOX_RECORD, MOCK_MISMATCH, OFFICIAL_VERIFIED, OFFICIAL_MISMATCH, OFFICIAL_NOT_FOUND, AUTH_ERROR, GATEWAY_REJECTED, PENDING_GATEWAY, UNAVAILABLE
    recommended_status: str  # PENDING_VERIFICATION, VERIFIED_OFFICIAL, MISMATCH_FLAGGED
    verification_source: str
    message: str
    matched_name: str | None = None
    matched_dob: date | None = None


class APAARVerificationProvider(Protocol):
    """Contract for official or sandbox APAAR identity verification providers."""

    provider_name: str
    is_mock: bool

    def verify_identity(self, apaar_id: str, full_name: str, dob: date) -> APAARVerificationResult:
        """Verify an APAAR ID against the configured identity backend."""
        ...


# Sandbox test records strictly for local development & consistency-mismatch testing.
SANDBOX_FIXTURES: dict[str, tuple[str, date]] = {
    "100000000001": ("Aarav Sharma", date(2005, 4, 15)),
    "100000000002": ("Priya Nair", date(2004, 11, 22)),
    "100000000003": ("Rahul Kumar", date(2005, 8, 9)),
    "100000000004": ("Sneha Deshmukh", date(2006, 1, 30)),
    "100000000005": ("Vikram Verma", date(2005, 6, 18)),
}


def _normalize_name(name: str) -> str:
    return " ".join(name.strip().lower().split())


def _parse_gateway_date(raw_value: Any) -> date | None:
    if isinstance(raw_value, date) and not isinstance(raw_value, datetime):
        return raw_value
    if not isinstance(raw_value, str):
        return None
    cleaned = raw_value.strip()
    if not cleaned:
        return None
    for fmt in ("%Y-%m-%d", "%d-%m-%Y", "%d/%m/%Y"):
        try:
            return datetime.strptime(cleaned[:10], fmt).date()
        except ValueError:
            continue
    return None


class MockAPAARProvider:
    """Clearly labeled development mock verification provider with retry simulation.

    Maintains PENDING_VERIFICATION status so unverified/mock IDs are never marked genuine.
    """

    provider_name = "MOCK_DEVELOPMENT_PROVIDER"
    is_mock = True

    def __init__(self, max_retries: int = 2, db: Session | None = None) -> None:
        self.db = db
        self.max_retries = max_retries

    def verify_identity(self, apaar_id: str, full_name: str, dob: date) -> APAARVerificationResult:
        attempts = 0
        last_error: Exception | None = None
        while attempts <= self.max_retries:
            try:
                return self._execute_sandbox_check(apaar_id, full_name, dob)
            except RuntimeError as exc:
                last_error = exc
                attempts += 1
                time.sleep(0.01)

        return APAARVerificationResult(
            provider_name=self.provider_name,
            is_mock=True,
            outcome="UNAVAILABLE",
            recommended_status="PENDING_VERIFICATION",
            verification_source="MOCK_SANDBOX_UNAVAILABLE",
            message=f"Mock verification retry exhausted ({last_error}); status kept PENDING_VERIFICATION.",
        )

    def _execute_sandbox_check(
        self, apaar_id: str, full_name: str, dob: date
    ) -> APAARVerificationResult:
        if self.db is None:
            record = SANDBOX_FIXTURES.get(apaar_id)
        else:
            row = self.db.get(SandboxIdentity, apaar_id)
            record = (row.name, row.dob) if row else None
        if record:
            expected_name, expected_dob = record
            name_matches = _normalize_name(expected_name) == _normalize_name(full_name)
            dob_matches = expected_dob == dob
            if name_matches and dob_matches:
                return APAARVerificationResult(
                    provider_name=self.provider_name,
                    is_mock=True,
                    outcome="MOCK_SANDBOX_MATCH",
                    recommended_status="PENDING_VERIFICATION",
                    verification_source="MOCK_DEVELOPMENT_PROVIDER",
                    message=(
                        "Sandbox consistency matched, but official government APAAR API is not "
                        "connected; status remains PENDING_VERIFICATION."
                    ),
                    matched_name=expected_name,
                    matched_dob=expected_dob,
                )
            return APAARVerificationResult(
                provider_name=self.provider_name,
                is_mock=True,
                outcome="MOCK_MISMATCH",
                recommended_status="MISMATCH_FLAGGED",
                verification_source="MOCK_DEVELOPMENT_PROVIDER",
                message=(
                    "Sandbox demographic mismatch detected against test directory "
                    "(expected name/DOB differ). Flagged for manual review."
                ),
                matched_name=expected_name,
                matched_dob=expected_dob,
            )

        return APAARVerificationResult(
            provider_name=self.provider_name,
            is_mock=True,
            outcome="MOCK_NO_SANDBOX_RECORD",
            recommended_status="PENDING_VERIFICATION",
            verification_source="MOCK_DEVELOPMENT_PROVIDER",
            message=(
                "Official APAAR/ABC verification API not configured in development mode; "
                "status maintained as PENDING_VERIFICATION."
            ),
        )


class OfficialAPAARProvider:
    """Configurable HTTP client for an authorized APAAR / ABC / API Setu verification gateway.

    Requires VIDYA_SETU_APAAR_API_BASE_URL and VIDYA_SETU_APAAR_API_KEY (and optional client ID)
    from environment configuration. Falls back safely to PENDING_VERIFICATION on errors or when
    unprovisioned.
    """

    provider_name = "OFFICIAL_APAAR_ABC_GATEWAY"
    is_mock = False

    def __init__(
        self,
        base_url: str,
        api_key: str,
        verify_path: str = "/verify",
        client_id: str = "",
        timeout_seconds: float = 8.0,
        max_retries: int = 2,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.base_url = base_url.strip()
        self.api_key = api_key.strip()
        self.verify_path = verify_path.strip()
        self.client_id = client_id.strip()
        self.timeout_seconds = max(1.0, float(timeout_seconds))
        self.max_retries = max(0, int(max_retries))
        self._transport = transport

    def _build_verify_url(self) -> str:
        base = self.base_url.rstrip("/")
        path = self.verify_path.strip("/")
        if not path or base.endswith(f"/{path}"):
            return base
        return f"{base}/{path}"

    def _is_configured(self) -> bool:
        if not self.base_url or not self.api_key:
            return False
        parsed = urlparse(self.base_url)
        return parsed.scheme in {"http", "https"} and bool(parsed.netloc)

    def _build_headers(self) -> dict[str, str]:
        headers = {
            "Accept": "application/json",
            "Content-Type": "application/json",
            "Authorization": f"Bearer {self.api_key}",
            "X-API-Key": self.api_key,
        }
        if self.client_id:
            headers["X-Client-Id"] = self.client_id
        return headers

    def verify_identity(self, apaar_id: str, full_name: str, dob: date) -> APAARVerificationResult:
        if not self._is_configured():
            return APAARVerificationResult(
                provider_name=self.provider_name,
                is_mock=False,
                outcome="UNAVAILABLE",
                recommended_status="PENDING_VERIFICATION",
                verification_source="OFFICIAL_GATEWAY_NOT_CONFIGURED",
                message=(
                    "Official APAAR/ABC gateway endpoint or API credentials are not provisioned; "
                    "status maintained as PENDING_VERIFICATION."
                ),
            )

        target_url = self._build_verify_url()
        payload = {
            "apaar_id": apaar_id,
            "full_name": full_name,
            "dob": dob.isoformat(),
        }
        retryable_statuses = {429, 500, 502, 503, 504}
        last_error_reason = "Gateway unreachable"

        with httpx.Client(timeout=self.timeout_seconds, transport=self._transport) as client:
            for attempt in range(self.max_retries + 1):
                try:
                    response = client.post(target_url, json=payload, headers=self._build_headers())
                except (httpx.TimeoutException, httpx.TransportError) as exc:
                    last_error_reason = f"{type(exc).__name__}"
                    if attempt < self.max_retries:
                        delay = 0.01 if self._transport is not None else 0.15 * (2**attempt)
                        time.sleep(delay)
                        continue
                    return APAARVerificationResult(
                        provider_name=self.provider_name,
                        is_mock=False,
                        outcome="UNAVAILABLE",
                        recommended_status="PENDING_VERIFICATION",
                        verification_source="OFFICIAL_GATEWAY_UNAVAILABLE",
                        message=(
                            f"Official APAAR gateway request failed after {self.max_retries + 1} "
                            f"attempt(s) ({last_error_reason}); status maintained as PENDING_VERIFICATION."
                        ),
                    )

                if response.status_code in retryable_statuses:
                    last_error_reason = f"HTTP {response.status_code}"
                    if attempt < self.max_retries:
                        delay = 0.01 if self._transport is not None else 0.15 * (2**attempt)
                        time.sleep(delay)
                        continue
                    return APAARVerificationResult(
                        provider_name=self.provider_name,
                        is_mock=False,
                        outcome="UNAVAILABLE",
                        recommended_status="PENDING_VERIFICATION",
                        verification_source="OFFICIAL_GATEWAY_UNAVAILABLE",
                        message=(
                            f"Official APAAR gateway temporarily unavailable ({last_error_reason}); "
                            "status maintained as PENDING_VERIFICATION."
                        ),
                    )

                return self._interpret_response(response, full_name, dob)

        return APAARVerificationResult(
            provider_name=self.provider_name,
            is_mock=False,
            outcome="UNAVAILABLE",
            recommended_status="PENDING_VERIFICATION",
            verification_source="OFFICIAL_GATEWAY_UNAVAILABLE",
            message="Official APAAR gateway did not return a conclusive response.",
        )

    def _interpret_response(
        self, response: httpx.Response, submitted_name: str, submitted_dob: date
    ) -> APAARVerificationResult:
        if response.status_code in {401, 403}:
            return APAARVerificationResult(
                provider_name=self.provider_name,
                is_mock=False,
                outcome="AUTH_ERROR",
                recommended_status="PENDING_VERIFICATION",
                verification_source="OFFICIAL_GATEWAY_AUTH_ERROR",
                message=(
                    f"Official APAAR gateway rejected credentials (HTTP {response.status_code}); "
                    "status maintained as PENDING_VERIFICATION."
                ),
            )

        if response.status_code == 404:
            return APAARVerificationResult(
                provider_name=self.provider_name,
                is_mock=False,
                outcome="OFFICIAL_NOT_FOUND",
                recommended_status="PENDING_VERIFICATION",
                verification_source=self.provider_name,
                message="APAAR ID was not found by the configured APAAR gateway; kept PENDING_VERIFICATION.",
            )

        if response.status_code >= 400:
            return APAARVerificationResult(
                provider_name=self.provider_name,
                is_mock=False,
                outcome="GATEWAY_REJECTED",
                recommended_status="PENDING_VERIFICATION",
                verification_source=self.provider_name,
                message=(
                    f"APAAR gateway returned HTTP {response.status_code}; "
                    "status maintained as PENDING_VERIFICATION."
                ),
            )

        try:
            raw_json = response.json()
        except ValueError:
            return APAARVerificationResult(
                provider_name=self.provider_name,
                is_mock=False,
                outcome="UNAVAILABLE",
                recommended_status="PENDING_VERIFICATION",
                verification_source="OFFICIAL_GATEWAY_INVALID_RESPONSE",
                message="Official APAAR gateway returned non-JSON payload; status maintained as PENDING_VERIFICATION.",
            )

        if not isinstance(raw_json, dict):
            return APAARVerificationResult(
                provider_name=self.provider_name,
                is_mock=False,
                outcome="UNAVAILABLE",
                recommended_status="PENDING_VERIFICATION",
                verification_source="OFFICIAL_GATEWAY_INVALID_RESPONSE",
                message="Official APAAR gateway returned unexpected response format.",
            )

        body = (
            raw_json["data"]
            if isinstance(raw_json.get("data"), dict)
            and any(k in raw_json["data"] for k in ("verified", "valid", "status", "verification_status"))
            else raw_json
        )

        explicit_bool = body.get("verified") if "verified" in body else body.get("valid")
        raw_status = str(body.get("status") or body.get("verification_status") or "").strip().upper()
        matched_name = body.get("full_name") or body.get("name") or body.get("student_name")
        matched_name_str = str(matched_name).strip() if matched_name else None
        matched_dob = _parse_gateway_date(body.get("dob") or body.get("date_of_birth"))
        gateway_msg = str(body.get("message") or "").strip()

        if explicit_bool is False or raw_status in {"NOT_FOUND", "INVALID", "UNVERIFIED", "FAILED", "REJECTED"}:
            return APAARVerificationResult(
                provider_name=self.provider_name,
                is_mock=False,
                outcome="OFFICIAL_NOT_FOUND",
                recommended_status="PENDING_VERIFICATION",
                verification_source=self.provider_name,
                message=gateway_msg or "APAAR record could not be confirmed by official gateway.",
            )

        if raw_status in {"MISMATCH", "MISMATCH_FLAGGED", "DEMOGRAPHIC_MISMATCH"}:
            return APAARVerificationResult(
                provider_name=self.provider_name,
                is_mock=False,
                outcome="OFFICIAL_MISMATCH",
                recommended_status="MISMATCH_FLAGGED",
                verification_source=self.provider_name,
                message=gateway_msg or "Official gateway reported a demographic mismatch; flagged for manual review.",
                matched_name=matched_name_str,
                matched_dob=matched_dob,
            )

        if body.get("verified") is True and matched_name_str and matched_dob:
            name_mismatch = (
                matched_name_str is not None
                and _normalize_name(matched_name_str) != _normalize_name(submitted_name)
            )
            dob_mismatch = matched_dob is not None and matched_dob != submitted_dob
            if name_mismatch or dob_mismatch:
                return APAARVerificationResult(
                    provider_name=self.provider_name,
                    is_mock=False,
                    outcome="OFFICIAL_MISMATCH",
                    recommended_status="MISMATCH_FLAGGED",
                    verification_source=self.provider_name,
                    message=(
                        "Level 4 consistency mismatch: official APAAR gateway demographic details "
                        "differ from submitted student record. Flagged for manual review."
                    ),
                    matched_name=matched_name_str,
                    matched_dob=matched_dob,
                )

            return APAARVerificationResult(
                provider_name=self.provider_name,
                is_mock=False,
                outcome="OFFICIAL_VERIFIED",
                recommended_status="VERIFIED_OFFICIAL",
                verification_source=self.provider_name,
                message=gateway_msg or "APAAR identity officially verified against configured gateway.",
                matched_name=matched_name_str,
                matched_dob=matched_dob,
            )

        return APAARVerificationResult(
            provider_name=self.provider_name,
            is_mock=False,
            outcome="PENDING_GATEWAY",
            recommended_status="PENDING_VERIFICATION",
            verification_source=self.provider_name,
            message=gateway_msg or "APAAR verification remains pending from external gateway.",
        )


# Backward-compatible alias for any callers importing OfficialAPAARProviderStub
OfficialAPAARProviderStub = OfficialAPAARProvider


def get_apaar_provider(
    mode: str,
    base_url: str = "",
    api_key: str = "",
    verify_path: str = "/verify",
    client_id: str = "",
    timeout_seconds: float = 8.0,
    max_retries: int = 2,
    transport: httpx.BaseTransport | None = None,
    db: Session | None = None,
) -> APAARVerificationProvider:
    """Factory returning the configured APAAR verification provider."""
    normalized_mode = (mode or "mock").strip().lower()
    if normalized_mode == "official":
        return OfficialAPAARProvider(
            base_url=base_url,
            api_key=api_key,
            verify_path=verify_path,
            client_id=client_id,
            timeout_seconds=timeout_seconds,
            max_retries=max_retries,
            transport=transport,
        )
    return MockAPAARProvider(max_retries=max_retries, db=db)


def describe_apaar_provider(
    mode: str,
    base_url: str = "",
    api_key: str = "",
    verify_path: str = "/verify",
    client_id: str = "",
) -> dict[str, Any]:
    """Return sanitized provider configuration status without exposing secrets."""
    normalized_mode = (mode or "mock").strip().lower()
    parsed = urlparse(base_url.strip()) if base_url.strip() else None
    valid_url = bool(parsed and parsed.scheme in {"http", "https"} and parsed.netloc)
    has_key = bool(api_key.strip())
    official_ready = normalized_mode == "official" and valid_url and has_key

    return {
        "provider_mode": normalized_mode,
        "provider_name": (
            OfficialAPAARProvider.provider_name
            if normalized_mode == "official"
            else MockAPAARProvider.provider_name
        ),
        "is_mock": normalized_mode != "official",
        "official_gateway_configured": official_ready,
        "base_url_configured": valid_url,
        "api_key_configured": has_key,
        "client_id_configured": bool(client_id.strip()),
        "gateway_host": parsed.netloc if valid_url and parsed else None,
        "verify_path": verify_path.strip() or "/verify",
    }
