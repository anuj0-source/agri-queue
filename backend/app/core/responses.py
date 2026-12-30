"""Consistent API response envelope helpers."""

from typing import Any


def ok_response(data: Any, meta: dict[str, Any] | None = None) -> dict[str, Any]:
    """Return a standardized success response envelope."""
    return {
        "success": True,
        "data": data,
        "meta": meta or {},
        "error": None,
    }


def error_response(code: str, message: str, details: Any = None) -> dict[str, Any]:
    """Return a standardized error response envelope."""
    return {
        "success": False,
        "data": None,
        "meta": {},
        "error": {
            "code": code,
            "message": message,
            "details": details,
        },
    }
