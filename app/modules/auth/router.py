from __future__ import annotations

from fastapi import APIRouter, Body, Depends, Request, Response
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.dependencies import get_current_user, get_db
from app.core.errors import UnauthorizedError
from app.core.rate_limit import limiter
from app.modules.auth import service
from app.modules.auth.models import User
from app.modules.auth.schemas import (
    AuthResponse,
    LoginRequest,
    LogoutRequest,
    MessageResponse,
    PasswordResetConfirm,
    PasswordResetRequest,
    RefreshRequest,
    RegisterRequest,
    TokenPair,
    UserOut,
)

router = APIRouter(prefix="/auth", tags=["auth"])

# Browser clients send this header to receive the refresh token as an
# HttpOnly cookie instead of in the JSON body, so page JavaScript (and any
# XSS) can never read the long-lived token. API clients keep the body flow.
TRANSPORT_HEADER = "x-auth-transport"


def _cookie_mode(request: Request) -> bool:
    return request.headers.get(TRANSPORT_HEADER, "").lower() == "cookie"


def _set_refresh_cookie(response: Response, refresh_token: str) -> None:
    response.set_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        value=refresh_token,
        max_age=settings.JWT_REFRESH_TTL_DAYS * 24 * 3600,
        path=settings.REFRESH_COOKIE_PATH,
        httponly=True,
        secure=settings.refresh_cookie_secure,
        samesite="strict",
    )


def _clear_refresh_cookie(response: Response) -> None:
    response.delete_cookie(
        key=settings.REFRESH_COOKIE_NAME,
        path=settings.REFRESH_COOKIE_PATH,
        httponly=True,
        secure=settings.refresh_cookie_secure,
        samesite="strict",
    )


def _deliver_refresh(request: Request, response: Response, refresh_token: str) -> str | None:
    """Put the refresh token in a cookie (browser) or return it for the body."""
    if _cookie_mode(request):
        _set_refresh_cookie(response, refresh_token)
        return None
    return refresh_token


def _incoming_refresh(request: Request, body_token: str | None) -> str:
    token = body_token or request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if not token:
        raise UnauthorizedError("Refresh token required")
    return token


def _auth_response(user: User, access: str, refresh: str | None) -> AuthResponse:
    return AuthResponse(
        access_token=access,
        refresh_token=refresh,
        expires_in=settings.JWT_ACCESS_TTL_MIN * 60,
        user=UserOut.model_validate(user),
    )


@router.post("/register", response_model=AuthResponse, status_code=201)
@limiter.limit("3/minute")
async def register(
    request: Request,
    response: Response,
    payload: RegisterRequest,
    session: AsyncSession = Depends(get_db),
) -> AuthResponse:
    user = await service.register_user(
        session,
        email=payload.email,
        password=payload.password,
        full_name=payload.full_name,
        role=payload.role,
    )
    access, refresh = await service.issue_tokens(session, user)
    return _auth_response(user, access, _deliver_refresh(request, response, refresh))


@router.post("/login", response_model=AuthResponse)
@limiter.limit("5/minute")
async def login(
    request: Request,
    response: Response,
    payload: LoginRequest,
    session: AsyncSession = Depends(get_db),
) -> AuthResponse:
    user = await service.authenticate(session, email=payload.email, password=payload.password)
    access, refresh = await service.issue_tokens(session, user)
    return _auth_response(user, access, _deliver_refresh(request, response, refresh))


@router.post("/refresh", response_model=TokenPair)
@limiter.limit("30/minute")
async def refresh(
    request: Request,
    response: Response,
    payload: RefreshRequest = Body(default_factory=RefreshRequest),
    session: AsyncSession = Depends(get_db),
) -> TokenPair:
    raw = _incoming_refresh(request, payload.refresh_token)
    _user, access, refresh_token = await service.rotate_refresh_token(session, raw)
    return TokenPair(
        access_token=access,
        refresh_token=_deliver_refresh(request, response, refresh_token),
        expires_in=settings.JWT_ACCESS_TTL_MIN * 60,
    )


@router.post("/logout", response_model=MessageResponse)
async def logout(
    request: Request,
    response: Response,
    payload: LogoutRequest = Body(default_factory=LogoutRequest),
    current: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> MessageResponse:
    _clear_refresh_cookie(response)
    raw = payload.refresh_token or request.cookies.get(settings.REFRESH_COOKIE_NAME)
    if raw:
        try:
            await service.revoke_token_family(session, user_id=current.id, raw_token=raw)
        except UnauthorizedError:
            # Logout is idempotent: an unknown or foreign token is simply ignored.
            pass
    return MessageResponse(message="Logged out")


@router.post("/password-reset/request", response_model=MessageResponse)
@limiter.limit("3/minute")
async def password_reset_request(
    request: Request,
    payload: PasswordResetRequest,
    session: AsyncSession = Depends(get_db),
) -> MessageResponse:
    await service.request_password_reset(session, email=payload.email)
    return MessageResponse(
        message="If an account exists for that email, a reset link has been sent."
    )


@router.post("/password-reset/confirm", response_model=MessageResponse)
@limiter.limit("5/minute")
async def password_reset_confirm(
    request: Request,
    payload: PasswordResetConfirm,
    session: AsyncSession = Depends(get_db),
) -> MessageResponse:
    await service.confirm_password_reset(
        session, token=payload.token, new_password=payload.new_password
    )
    return MessageResponse(message="Password updated. Please log in again.")


@router.get("/me", response_model=UserOut)
async def me(current: User = Depends(get_current_user)) -> UserOut:
    return UserOut.model_validate(current)
