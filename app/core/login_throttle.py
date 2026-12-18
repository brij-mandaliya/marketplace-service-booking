"""Per-account login throttling.

IP-based rate limits are easy to sidestep (botnets, rotating proxies), so
failed logins are also counted per *account*. After ``LOGIN_MAX_FAILURES``
failures within the lockout window, further attempts for that email are
refused until the window expires. Keys are hashed so Redis never stores email
addresses. Redis outages fail open: availability of login beats throttling.
"""

from __future__ import annotations

import hashlib

from app.core.config import settings
from app.core.errors import TooManyRequestsError
from app.core.logging import get_logger
from app.core.redis import get_redis_client

logger = get_logger("auth.throttle")


def _key(email: str) -> str:
    digest = hashlib.sha256(email.strip().lower().encode("utf-8")).hexdigest()
    return f"login_fail:{digest}"


async def ensure_not_locked(email: str) -> None:
    if not settings.RATE_LIMIT_ENABLED:
        return
    try:
        failures = await get_redis_client().get(_key(email))
    except Exception:  # noqa: BLE001
        logger.warning("login_throttle.redis_unavailable")
        return
    if failures is not None and int(failures) >= settings.LOGIN_MAX_FAILURES:
        raise TooManyRequestsError(
            "Too many failed login attempts. Try again in "
            f"{settings.LOGIN_LOCKOUT_MINUTES} minutes or reset your password."
        )


async def record_failure(email: str) -> None:
    if not settings.RATE_LIMIT_ENABLED:
        return
    try:
        client = get_redis_client()
        key = _key(email)
        count = await client.incr(key)
        if count == 1:
            await client.expire(key, settings.LOGIN_LOCKOUT_MINUTES * 60)
    except Exception:  # noqa: BLE001
        logger.warning("login_throttle.redis_unavailable")


async def clear_failures(email: str) -> None:
    if not settings.RATE_LIMIT_ENABLED:
        return
    try:
        await get_redis_client().delete(_key(email))
    except Exception:  # noqa: BLE001
        logger.warning("login_throttle.redis_unavailable")
