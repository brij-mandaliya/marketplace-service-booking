from __future__ import annotations

from typing import Any

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from sqlalchemy.exc import IntegrityError
from starlette.exceptions import HTTPException as StarletteHTTPException


class AppError(Exception):
    """Base class for domain errors mapped to RFC 7807 Problem Details."""

    status_code: int = 400
    error_type: str = "about:blank"
    title: str = "Bad Request"

    def __init__(self, detail: str = "", *, extra: dict[str, Any] | None = None) -> None:
        super().__init__(detail)
        self.detail = detail or self.title
        self.extra = extra or {}


class BadRequestError(AppError):
    status_code = 400
    error_type = "https://errors.marketplace/bad-request"
    title = "Bad Request"


class UnauthorizedError(AppError):
    status_code = 401
    error_type = "https://errors.marketplace/unauthorized"
    title = "Unauthorized"


class ForbiddenError(AppError):
    status_code = 403
    error_type = "https://errors.marketplace/forbidden"
    title = "Forbidden"


class NotFoundError(AppError):
    status_code = 404
    error_type = "https://errors.marketplace/not-found"
    title = "Not Found"


class ConflictError(AppError):
    status_code = 409
    error_type = "https://errors.marketplace/conflict"
    title = "Conflict"


class SlotUnavailableError(ConflictError):
    error_type = "https://errors.marketplace/slot-unavailable"
    title = "Slot Unavailable"


class InvalidTransitionError(ConflictError):
    error_type = "https://errors.marketplace/invalid-transition"
    title = "Invalid Booking Transition"


class TooManyRequestsError(AppError):
    status_code = 429
    error_type = "https://errors.marketplace/too-many-requests"
    title = "Too Many Requests"


class PaymentProviderError(AppError):
    status_code = 502
    error_type = "https://errors.marketplace/payment-provider"
    title = "Payment Provider Error"


class PermanentError(Exception):
    """Raised by webhook handlers for failures that should not be retried."""


class TransientError(Exception):
    """Raised for failures worth retrying (network, lock timeout, provider 5xx)."""


def _problem(
    request: Request,
    *,
    status: int,
    title: str,
    detail: str,
    error_type: str = "about:blank",
    extra: dict[str, Any] | None = None,
) -> JSONResponse:
    request_id = getattr(request.state, "request_id", None)
    body: dict[str, Any] = {
        "type": error_type,
        "title": title,
        "status": status,
        "detail": detail,
        "request_id": request_id,
    }
    if extra:
        body.update(extra)
    return JSONResponse(
        body,
        status_code=status,
        media_type="application/problem+json",
    )


def register_exception_handlers(app: FastAPI) -> None:
    @app.exception_handler(AppError)
    async def _app_error_handler(request: Request, exc: AppError) -> JSONResponse:
        return _problem(
            request,
            status=exc.status_code,
            title=exc.title,
            detail=exc.detail,
            error_type=exc.error_type,
            extra=exc.extra,
        )

    @app.exception_handler(RequestValidationError)
    async def _validation_handler(request: Request, exc: RequestValidationError) -> JSONResponse:
        return _problem(
            request,
            status=422,
            title="Validation Error",
            detail="Request validation failed",
            error_type="https://errors.marketplace/validation",
            extra={"errors": exc.errors()},
        )

    @app.exception_handler(StarletteHTTPException)
    async def _http_handler(request: Request, exc: StarletteHTTPException) -> JSONResponse:
        return _problem(
            request,
            status=exc.status_code,
            title=str(exc.detail) if isinstance(exc.detail, str) else "HTTP Error",
            detail=str(exc.detail),
        )

    @app.exception_handler(IntegrityError)
    async def _integrity_handler(request: Request, exc: IntegrityError) -> JSONResponse:
        # Application-level handling should normally prevent this. The most
        # common reachable case is the bookings exclusion constraint.
        text = str(exc.orig) if exc.orig else str(exc)
        if "no_overlapping_bookings" in text:
            return _problem(
                request,
                status=409,
                title="Slot Unavailable",
                detail="That time slot is no longer available.",
                error_type="https://errors.marketplace/slot-unavailable",
            )
        return _problem(
            request,
            status=409,
            title="Conflict",
            detail="The request conflicts with existing data.",
            error_type="https://errors.marketplace/conflict",
        )
