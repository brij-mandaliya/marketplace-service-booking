from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import ConflictError, ForbiddenError, UnauthorizedError
from app.core.security import (
    InvalidTokenError,
    create_access_token,
    create_password_reset_token,
    decode_password_reset_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    password_fingerprint,
    verify_password,
    verify_password_dummy,
)
from app.modules.auth.models import RefreshToken, User, UserRole, UserStatus
from app.modules.vendors.models import OnboardingStatus, VendorProfile

logger = __import__("structlog").get_logger("auth")


def _now() -> datetime:
    return datetime.now(timezone.utc)


async def register_user(
    session: AsyncSession,
    *,
    email: str,
    password: str,
    full_name: str,
    role: str,
) -> User:
    normalized = email.strip().lower()
    existing = (
        await session.execute(select(User).where(User.email == normalized))
    ).scalar_one_or_none()
    if existing is not None:
        raise ConflictError("An account with that email already exists")

    try:
        user_role = UserRole(role)
    except ValueError as exc:
        raise ConflictError("Invalid role") from exc

    user = User(
        email=normalized,
        password_hash=hash_password(password),
        full_name=full_name.strip(),
        role=user_role,
    )
    session.add(user)
    await session.flush()

    if user.role == UserRole.VENDOR:
        session.add(
            VendorProfile(
                user_id=user.id,
                display_name=user.full_name,
                onboarding_status=OnboardingStatus.PENDING,
            )
        )
    await session.flush()
    return user


async def authenticate(session: AsyncSession, *, email: str, password: str) -> User:
    from app.core import login_throttle

    normalized = email.strip().lower()
    await login_throttle.ensure_not_locked(normalized)
    user = (
        await session.execute(select(User).where(User.email == normalized))
    ).scalar_one_or_none()
    if user is None:
        verify_password_dummy(password)  # equalise timing with real accounts
        await login_throttle.record_failure(normalized)
        raise UnauthorizedError("Invalid email or password")
    if not verify_password(password, user.password_hash):
        await login_throttle.record_failure(normalized)
        raise UnauthorizedError("Invalid email or password")
    if user.status != UserStatus.ACTIVE:
        raise ForbiddenError("This account is suspended")
    await login_throttle.clear_failures(normalized)
    return user


async def issue_tokens(session: AsyncSession, user: User) -> tuple[str, str]:
    access = create_access_token(user.id, user.role.value)
    raw_refresh = generate_refresh_token()
    session.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_refresh_token(raw_refresh),
            family_id=uuid.uuid4(),
            expires_at=_now() + timedelta(days=settings.JWT_REFRESH_TTL_DAYS),
        )
    )
    await session.flush()
    return access, raw_refresh


async def _is_benign_retry(session: AsyncSession, token: RefreshToken) -> bool:
    """A rotated (not logged-out) token presented again within the grace window.

    Rotation leaves a live successor in the family; logout, password reset and
    theft detection revoke the whole family, so those never qualify.
    """
    grace = settings.REFRESH_REUSE_GRACE_SECONDS
    if grace <= 0 or token.revoked_at is None:
        return False
    if token.revoked_at < _now() - timedelta(seconds=grace):
        return False
    live_successor = (
        await session.execute(
            select(RefreshToken.id)
            .where(
                RefreshToken.family_id == token.family_id,
                RefreshToken.revoked_at.is_(None),
                RefreshToken.created_at >= token.created_at,
                RefreshToken.id != token.id,
            )
            .limit(1)
        )
    ).scalar_one_or_none()
    return live_successor is not None


async def rotate_refresh_token(session: AsyncSession, raw_token: str) -> tuple[User, str, str]:
    token_hash = hash_refresh_token(raw_token)
    token = (
        await session.execute(
            select(RefreshToken).where(RefreshToken.token_hash == token_hash).with_for_update()
        )
    ).scalar_one_or_none()
    if token is None:
        raise UnauthorizedError("Invalid refresh token")

    if token.revoked_at is not None and await _is_benign_retry(session, token):
        # The client lost the response of a rotation moments ago (page reload,
        # navigation, flaky network) and is retrying with the old cookie.
        # Issue another token in the same family instead of logging them out.
        pass
    elif token.revoked_at is not None:
        # Re-use of a rotated token: assume theft, revoke the whole family.
        await session.execute(
            update(RefreshToken)
            .where(
                RefreshToken.family_id == token.family_id,
                RefreshToken.revoked_at.is_(None),
            )
            .values(revoked_at=_now())
        )
        # Commit before raising so the revocation survives the request rollback.
        await session.commit()
        raise UnauthorizedError("Refresh token reuse detected; please log in again")

    if token.expires_at <= _now():
        raise UnauthorizedError("Refresh token expired")

    user = await session.get(User, token.user_id)
    if user is None or user.status != UserStatus.ACTIVE:
        raise UnauthorizedError("User is not active")

    if token.revoked_at is None:
        token.revoked_at = _now()
    raw_refresh = generate_refresh_token()
    session.add(
        RefreshToken(
            user_id=user.id,
            token_hash=hash_refresh_token(raw_refresh),
            family_id=token.family_id,
            expires_at=_now() + timedelta(days=settings.JWT_REFRESH_TTL_DAYS),
        )
    )
    access = create_access_token(user.id, user.role.value)
    await session.flush()
    return user, access, raw_refresh


async def revoke_token_family(session: AsyncSession, *, user_id: uuid.UUID, raw_token: str) -> None:
    token = (
        await session.execute(
            select(RefreshToken).where(RefreshToken.token_hash == hash_refresh_token(raw_token))
        )
    ).scalar_one_or_none()
    if token is None or token.user_id != user_id:
        raise UnauthorizedError("Invalid refresh token")
    await session.execute(
        update(RefreshToken)
        .where(
            RefreshToken.family_id == token.family_id,
            RefreshToken.revoked_at.is_(None),
        )
        .values(revoked_at=_now())
    )


def build_password_reset_link(user: User) -> str:
    token = create_password_reset_token(user.id, user.password_hash)
    return f"{settings.WEB_URL}/reset-password?token={token}"


async def request_password_reset(session: AsyncSession, *, email: str) -> None:
    normalized = email.strip().lower()
    user = (
        await session.execute(select(User).where(User.email == normalized))
    ).scalar_one_or_none()
    if user is None or user.status != UserStatus.ACTIVE:
        # Do not leak account existence.
        return
    from app.workers.enqueue import enqueue_after_commit
    from app.workers.tasks_email import send_password_reset_email

    # Sent by a worker, so the response time does not reveal whether the
    # account exists (no email provider round-trip on the request path).
    enqueue_after_commit(session, send_password_reset_email, str(user.id))
    await session.commit()


async def confirm_password_reset(session: AsyncSession, *, token: str, new_password: str) -> None:
    try:
        payload = decode_password_reset_token(token)
    except InvalidTokenError as exc:
        raise UnauthorizedError("Invalid or expired reset token") from exc
    try:
        user_id = uuid.UUID(payload["sub"])
    except (KeyError, ValueError) as exc:
        raise UnauthorizedError("Invalid or expired reset token") from exc
    user = await session.get(User, user_id, with_for_update=True)
    if user is None:
        raise UnauthorizedError("Invalid or expired reset token")
    # Single use: the token is bound to the password hash it was issued for.
    if payload.get("pwf") != password_fingerprint(user.password_hash):
        raise UnauthorizedError("This reset link has already been used or is no longer valid")
    user.password_hash = hash_password(new_password)
    # Revoke every refresh token for this user after a password change.
    await session.execute(
        update(RefreshToken)
        .where(RefreshToken.user_id == user.id, RefreshToken.revoked_at.is_(None))
        .values(revoked_at=_now())
    )
    await session.flush()
