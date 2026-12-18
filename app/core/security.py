from __future__ import annotations

import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

import jwt
from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from app.core.config import settings

_hasher = PasswordHasher()


class InvalidTokenError(Exception):
    """Raised when a JWT is missing, malformed, or expired."""


# ---------------------------------------------------------------------------
# Passwords
# ---------------------------------------------------------------------------
def hash_password(password: str) -> str:
    return _hasher.hash(password)


def verify_password(password: str, password_hash: str) -> bool:
    try:
        return _hasher.verify(password_hash, password)
    except (VerifyMismatchError, InvalidHashError):
        return False


_dummy_hash: str | None = None


def verify_password_dummy(password: str) -> None:
    """Spend the same time as a real verification (for unknown accounts).

    Without this, a login for a non-existent email returns measurably faster
    than one for a real account, which leaks which emails are registered.
    """
    global _dummy_hash
    if _dummy_hash is None:
        _dummy_hash = _hasher.hash(secrets.token_urlsafe(16))
    verify_password(password, _dummy_hash)


def password_fingerprint(password_hash: str) -> str:
    """Short, non-reversible fingerprint of the *current* password hash.

    Embedded in password-reset tokens: once the password changes, the hash
    changes, and every outstanding reset token stops working (single use).
    """
    return hashlib.sha256(password_hash.encode("utf-8")).hexdigest()[:32]


def needs_rehash(password_hash: str) -> bool:
    try:
        return _hasher.check_needs_rehash(password_hash)
    except InvalidHashError:
        return True


# ---------------------------------------------------------------------------
# Access tokens (JWT)
# ---------------------------------------------------------------------------
def _encode(payload: dict[str, Any], ttl: timedelta) -> str:
    now = datetime.now(timezone.utc)
    body = {**payload, "iat": int(now.timestamp()), "exp": int((now + ttl).timestamp())}
    return jwt.encode(body, settings.JWT_SECRET, algorithm=settings.JWT_ALGORITHM)


def create_access_token(user_id: uuid.UUID | str, role: str) -> str:
    return _encode(
        {"sub": str(user_id), "role": role, "type": "access"},
        timedelta(minutes=settings.JWT_ACCESS_TTL_MIN),
    )


def decode_access_token(token: str) -> dict[str, Any]:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except jwt.PyJWTError as exc:  # includes ExpiredSignatureError
        raise InvalidTokenError("Invalid or expired access token") from exc
    if payload.get("type") != "access":
        raise InvalidTokenError("Wrong token type")
    return payload


def create_password_reset_token(user_id: uuid.UUID | str, password_hash: str) -> str:
    return _encode(
        {
            "sub": str(user_id),
            "type": "password_reset",
            "pwf": password_fingerprint(password_hash),
        },
        timedelta(minutes=settings.PASSWORD_RESET_TTL_MIN),
    )


def decode_password_reset_token(token: str) -> dict[str, Any]:
    try:
        payload = jwt.decode(token, settings.JWT_SECRET, algorithms=[settings.JWT_ALGORITHM])
    except jwt.PyJWTError as exc:
        raise InvalidTokenError("Invalid or expired reset token") from exc
    if payload.get("type") != "password_reset":
        raise InvalidTokenError("Wrong token type")
    return payload


# ---------------------------------------------------------------------------
# Refresh tokens (opaque, stored hashed)
# ---------------------------------------------------------------------------
def generate_refresh_token() -> str:
    return secrets.token_urlsafe(48)


def hash_refresh_token(raw_token: str) -> str:
    return hashlib.sha256(raw_token.encode("utf-8")).hexdigest()
