from __future__ import annotations

import re
import time
import uuid

import structlog
from starlette.types import ASGIApp, Message, Receive, Scope, Send

logger = structlog.get_logger("http")

# Client-supplied request ids end up in logs and response headers; accept only
# short, boring values so they cannot inject log lines or oversized headers.
_REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9._:-]{1,128}$")


class RequestContextMiddleware:
    """Pure ASGI middleware.

    Adds a correlation id to every request, records latency, and attaches
    security headers. Implemented as raw ASGI (not BaseHTTPMiddleware) so the
    raw request body remains untouched for Stripe signature verification.
    """

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = dict(scope.get("headers") or [])
        incoming = headers.get(b"x-request-id")
        candidate = incoming.decode("latin-1") if incoming else ""
        request_id = candidate if _REQUEST_ID_RE.match(candidate) else f"req_{uuid.uuid4().hex}"
        scope.setdefault("state", {})
        scope["state"]["request_id"] = request_id

        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(request_id=request_id)
        started = time.perf_counter()

        async def send_wrapper(message: Message) -> None:
            if message["type"] == "http.response.start":
                raw_headers = list(message.get("headers", []))
                raw_headers.append((b"x-request-id", request_id.encode("latin-1")))
                raw_headers.append((b"x-content-type-options", b"nosniff"))
                raw_headers.append((b"x-frame-options", b"DENY"))
                raw_headers.append((b"referrer-policy", b"strict-origin-when-cross-origin"))
                raw_headers.append(
                    (b"permissions-policy", b"geolocation=(), microphone=(), camera=()")
                )
                if scope.get("scheme") == "https":
                    raw_headers.append(
                        (
                            b"strict-transport-security",
                            b"max-age=31536000; includeSubDomains",
                        )
                    )
                message["headers"] = raw_headers
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        finally:
            duration_ms = round((time.perf_counter() - started) * 1000, 2)
            logger.info(
                "request.completed",
                method=scope.get("method"),
                path=scope.get("path"),
                duration_ms=duration_ms,
            )
            structlog.contextvars.clear_contextvars()
