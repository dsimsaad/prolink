"""Service-to-service key verification and request size limits."""

from __future__ import annotations

import hmac
from typing import NoReturn

from fastapi import Header, HTTPException, Request

from app.config import get_insight_api_key

MAX_BULK_BODY_BYTES = 2 * 1024 * 1024  # 2 MB


class InsightHttpError(HTTPException):
    """HTTPException carrying an explicit structured code and message."""

    def __init__(self, status_code: int, code: str, message: str) -> None:
        super().__init__(status_code=status_code, detail={"code": code, "message": message})


def _fail(status_code: int, code: str, message: str) -> NoReturn:
    raise InsightHttpError(status_code=status_code, code=code, message=message)


async def verify_insight_key(
    x_insight_key: str | None = Header(default=None, alias="X-Insight-Key"),
) -> None:
    """Require X-Insight-Key matching INSIGHT_API_KEY in constant time; 503 if unset."""
    configured = get_insight_api_key()
    if not configured:
        _fail(503, "not_configured", "Insight API key is not configured.")
    if not x_insight_key:
        _fail(401, "unauthorized", "Missing X-Insight-Key header.")
    if not hmac.compare_digest(x_insight_key.encode("utf-8"), configured.encode("utf-8")):
        _fail(401, "unauthorized", "Invalid X-Insight-Key header.")


async def enforce_body_limit(request: Request, max_bytes: int = MAX_BULK_BODY_BYTES) -> None:
    """Reject requests whose Content-Length or actual streamed body exceeds max_bytes with 413."""
    raw_len = request.headers.get("content-length")
    if raw_len is not None:
        try:
            if int(raw_len) > max_bytes:
                _fail(413, "payload_too_large", "Request body exceeds 2 MB limit.")
        except ValueError:
            pass

    buf = bytearray()
    async for chunk in request.stream():
        buf.extend(chunk)
        if len(buf) > max_bytes:
            _fail(413, "payload_too_large", "Request body exceeds 2 MB limit.")
    request._body = bytes(buf)
