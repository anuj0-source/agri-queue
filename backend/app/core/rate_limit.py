"""Lightweight in-memory sliding-window rate limiter for sensitive endpoints."""

from collections import defaultdict, deque
import time
from fastapi import HTTPException, Request, status
from app.core.config import get_settings

_REQUEST_WINDOWS: dict[str, deque[float]] = defaultdict(deque)


def reset_rate_limits() -> None:
    """Clear rate-limit buckets (used by automated tests)."""
    _REQUEST_WINDOWS.clear()


def check_rate_limit(key: str, max_requests: int, window_seconds: int) -> None:
    """Enforce a sliding-window limit for the given bucket key."""
    now = time.monotonic()
    bucket = _REQUEST_WINDOWS[key]
    cutoff = now - window_seconds
    while bucket and bucket[0] < cutoff:
        bucket.popleft()
    if len(bucket) >= max_requests:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Rate limit exceeded. Please wait before retrying.",
        )
    bucket.append(now)


def rate_limit(max_requests: int, window_seconds: int, scope: str):
    """FastAPI dependency enforcing per-client IP rate limits."""

    def _guard(request: Request) -> None:
        settings = get_settings()
        if settings.ENVIRONMENT == "test":
            return
        client_host = request.client.host if request.client else "unknown"
        check_rate_limit(f"{scope}:{client_host}", max_requests, window_seconds)

    return _guard
