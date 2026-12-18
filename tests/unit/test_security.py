from __future__ import annotations

import uuid

import pytest

from app.core.security import (
    InvalidTokenError,
    create_access_token,
    create_password_reset_token,
    decode_access_token,
    decode_password_reset_token,
    generate_refresh_token,
    hash_password,
    hash_refresh_token,
    password_fingerprint,
    verify_password,
)


def test_password_hash_roundtrip() -> None:
    hashed = hash_password("correct horse battery staple")
    assert hashed != "correct horse battery staple"
    assert verify_password("correct horse battery staple", hashed)
    assert not verify_password("wrong password", hashed)


def test_access_token_roundtrip() -> None:
    user_id = uuid.uuid4()
    token = create_access_token(user_id, "CUSTOMER")
    payload = decode_access_token(token)
    assert payload["sub"] == str(user_id)
    assert payload["role"] == "CUSTOMER"


def test_access_token_rejects_garbage() -> None:
    with pytest.raises(InvalidTokenError):
        decode_access_token("not-a-token")


def test_password_reset_token_type_enforced() -> None:
    token = create_password_reset_token(uuid.uuid4(), "argon2-hash")
    assert decode_password_reset_token(token)["type"] == "password_reset"
    with pytest.raises(InvalidTokenError):
        decode_access_token(token)


def test_password_reset_token_is_bound_to_the_current_password() -> None:
    old_hash = hash_password("OldPassword1!")
    token = create_password_reset_token(uuid.uuid4(), old_hash)
    payload = decode_password_reset_token(token)
    assert payload["pwf"] == password_fingerprint(old_hash)
    # Changing the password changes the hash, so the token no longer matches.
    assert payload["pwf"] != password_fingerprint(hash_password("OldPassword1!"))
    assert old_hash not in token


def test_refresh_tokens_are_unique_and_hashed() -> None:
    raw_a = generate_refresh_token()
    raw_b = generate_refresh_token()
    assert raw_a != raw_b
    digest = hash_refresh_token(raw_a)
    assert len(digest) == 64
    assert raw_a not in digest
