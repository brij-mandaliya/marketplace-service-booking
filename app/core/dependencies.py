from __future__ import annotations

import uuid
from collections.abc import AsyncIterator

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import InvalidTokenError, decode_access_token
from app.db.session import AsyncSessionLocal
from app.modules.auth.models import User, UserRole, UserStatus
from app.modules.vendors.models import VendorProfile

bearer_scheme = HTTPBearer(auto_error=False)


async def get_db() -> AsyncIterator[AsyncSession]:
    """Yield a request-scoped session.

    Transaction ownership: service functions that change state commit
    explicitly at the point where their work is complete (so background tasks
    registered with ``enqueue_after_commit`` dispatch before the response is
    sent). The commit below is only a safety net for simple handlers that
    flush without committing; any exception rolls the transaction back.
    """
    async with AsyncSessionLocal() as session:
        try:
            yield session
            await session.commit()
        except Exception:
            await session.rollback()
            raise


async def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    session: AsyncSession = Depends(get_db),
) -> User:
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Authentication required",
            headers={"WWW-Authenticate": "Bearer"},
        )
    try:
        payload = decode_access_token(credentials.credentials)
    except InvalidTokenError as exc:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or expired token",
            headers={"WWW-Authenticate": "Bearer"},
        ) from exc

    try:
        user_id = uuid.UUID(payload["sub"])
    except (KeyError, ValueError) as exc:
        raise HTTPException(status_code=401, detail="Invalid token subject") from exc

    user = await session.get(User, user_id)
    if user is None or user.status != UserStatus.ACTIVE:
        raise HTTPException(status_code=401, detail="Inactive or unknown user")
    return user


def require_role(*roles: UserRole):
    async def checker(user: User = Depends(get_current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(status_code=403, detail="Forbidden")
        return user

    return checker


async def get_current_vendor(
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> VendorProfile:
    vendor = await session.get(VendorProfile, user.id)
    if vendor is None:
        raise HTTPException(status_code=404, detail="Vendor profile not found")
    return vendor


async def get_optional_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    session: AsyncSession = Depends(get_db),
) -> User | None:
    if credentials is None:
        return None
    try:
        payload = decode_access_token(credentials.credentials)
        user_id = uuid.UUID(payload["sub"])
    except (InvalidTokenError, ValueError, KeyError):
        return None
    user = await session.get(User, user_id)
    if user is None or user.status != UserStatus.ACTIVE:
        return None
    return user


def pagination_params(limit: int = 20, cursor: str | None = None) -> dict:
    return {"limit": max(1, min(limit, 100)), "cursor": cursor}


async def get_platform_commission_bps(session: AsyncSession) -> int:
    from app.core.config import settings
    from app.modules.admin.models import PlatformSetting

    row = await session.get(PlatformSetting, 1)
    return row.default_commission_bps if row else settings.DEFAULT_COMMISSION_BPS


__all__ = [
    "get_db",
    "get_current_user",
    "require_role",
    "get_current_vendor",
    "get_optional_user",
    "get_platform_commission_bps",
]
