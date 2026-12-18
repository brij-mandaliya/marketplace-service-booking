"""Auth and platform security: cookie transport, single-use reset links,
account lockout, mock-mode gating, metrics and request ids."""

from __future__ import annotations

import uuid

import httpx
import pytest
from sqlalchemy import select

from app.core.config import settings
from app.db.sync_session import sync_session
from app.modules.auth.models import User
from app.modules.auth.service import build_password_reset_link
from tests.integration.conftest import (
    PASSWORD,
    Marketplace,
    age_refresh_rotation,
    auth,
    unique_email,
)

pytestmark = pytest.mark.integration

COOKIE = {"X-Auth-Transport": "cookie"}


async def _register(client: httpx.AsyncClient, email: str | None = None) -> dict:
    email = email or unique_email("auth")
    r = await client.post(
        "/api/v1/auth/register",
        json={"email": email, "password": PASSWORD, "full_name": "Auth User"},
    )
    assert r.status_code == 201, r.text
    return r.json()


async def test_cookie_transport_keeps_refresh_token_out_of_javascript(
    client: httpx.AsyncClient,
) -> None:
    user = (await _register(client))["user"]

    login = await client.post(
        "/api/v1/auth/login", json={"email": user["email"], "password": PASSWORD}, headers=COOKIE
    )
    assert login.status_code == 200, login.text
    assert login.json()["refresh_token"] is None
    set_cookie = login.headers["set-cookie"].lower()
    assert "httponly" in set_cookie and "samesite=strict" in set_cookie
    assert "path=/api/v1/auth" in set_cookie
    first_cookie = client.cookies.get(settings.REFRESH_COOKIE_NAME)
    assert first_cookie

    refreshed = await client.post("/api/v1/auth/refresh", json={}, headers=COOKIE)
    assert refreshed.status_code == 200, refreshed.text
    assert refreshed.json()["refresh_token"] is None
    assert client.cookies.get(settings.REFRESH_COOKIE_NAME) != first_cookie

    # Re-using the rotated cookie is detected as theft and kills the family.
    age_refresh_rotation(first_cookie)  # outside the lost-response grace window
    replay = await client.post(
        "/api/v1/auth/refresh", json={"refresh_token": first_cookie}, headers=COOKIE
    )
    assert replay.status_code == 401

    logout = await client.post(
        "/api/v1/auth/logout",
        json={},
        headers={**COOKIE, **auth(refreshed.json()["access_token"])},
    )
    assert logout.status_code == 200, logout.text
    assert client.cookies.get(settings.REFRESH_COOKIE_NAME) is None
    assert (await client.post("/api/v1/auth/refresh", json={}, headers=COOKIE)).status_code == 401


async def test_body_transport_still_works_for_api_clients(client: httpx.AsyncClient) -> None:
    body = await _register(client)
    assert body["refresh_token"]
    r = await client.post("/api/v1/auth/refresh", json={"refresh_token": body["refresh_token"]})
    assert r.status_code == 200, r.text
    assert r.json()["refresh_token"]


async def test_password_reset_link_works_exactly_once(client: httpx.AsyncClient) -> None:
    email = unique_email("reset")
    await _register(client, email)
    r = await client.post("/api/v1/auth/password-reset/request", json={"email": email})
    assert r.status_code == 200
    with sync_session() as session:
        user = session.execute(select(User).where(User.email == email)).scalar_one()
        token = build_password_reset_link(user).split("token=", 1)[1]

    first = await client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": token, "new_password": "BrandNewPass1!"},
    )
    assert first.status_code == 200, first.text
    second = await client.post(
        "/api/v1/auth/password-reset/confirm",
        json={"token": token, "new_password": "AttackerPass1!"},
    )
    assert second.status_code == 401, second.text

    ok = await client.post(
        "/api/v1/auth/login", json={"email": email, "password": "BrandNewPass1!"}
    )
    assert ok.status_code == 200


async def test_reset_request_does_not_reveal_unknown_accounts(client: httpx.AsyncClient) -> None:
    r = await client.post(
        "/api/v1/auth/password-reset/request", json={"email": unique_email("nobody")}
    )
    assert r.status_code == 200
    assert "If an account exists" in r.json()["message"]


async def test_account_locks_after_repeated_failures(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    monkeypatch.setattr(settings, "LOGIN_MAX_FAILURES", 3)
    email = unique_email("lockout")
    await _register(client, email)

    for _ in range(3):
        bad = await client.post("/api/v1/auth/login", json={"email": email, "password": "wrong!"})
        assert bad.status_code == 401

    # Even the right password is refused while the account is locked,
    # whatever IP the attacker rotates through.
    locked = await client.post(
        "/api/v1/auth/login",
        json={"email": email, "password": PASSWORD},
        headers={"X-Forwarded-For": f"10.0.0.{uuid.uuid4().int % 250}"},
    )
    assert locked.status_code == 429, locked.text


async def test_mock_payment_paths_are_disabled_outside_development(
    market: Marketplace, monkeypatch: pytest.MonkeyPatch
) -> None:
    _c, token = await market.register()
    booking = (await market.book(token)).json()
    monkeypatch.setattr(settings, "APP_ENV", "staging")

    pay = await market.client.post(
        f"/api/v1/bookings/{booking['id']}/mock-pay", headers=auth(token)
    )
    assert pay.status_code == 404
    forged = await market.client.post(
        "/webhooks/stripe",
        json={
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "checkout.session.completed",
            "data": {"object": {"metadata": {"booking_id": booking["id"]}}},
        },
    )
    assert forged.status_code in (400, 503), forged.text
    monkeypatch.setattr(settings, "APP_ENV", "development")
    assert (await market.get_booking(booking["id"], token))["status"] == "PENDING_PAYMENT"


async def test_metrics_require_token_when_configured(
    client: httpx.AsyncClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(settings, "METRICS_TOKEN", "s3cret-metrics")
    assert (await client.get("/metrics")).status_code == 401
    assert (
        await client.get("/metrics", headers={"Authorization": "Bearer wrong"})
    ).status_code == 401
    ok = await client.get("/metrics", headers={"Authorization": "Bearer s3cret-metrics"})
    assert ok.status_code == 200


async def test_request_id_is_validated(client: httpx.AsyncClient) -> None:
    good = await client.get("/health", headers={"X-Request-ID": "trace-123.abc"})
    assert good.headers["x-request-id"] == "trace-123.abc"
    bad = await client.get("/health", headers={"X-Request-ID": "x" * 500})
    assert bad.headers["x-request-id"].startswith("req_")


async def _login_tokens(client: httpx.AsyncClient, email: str) -> str:
    r = await client.post("/api/v1/auth/login", json={"email": email, "password": PASSWORD})
    assert r.status_code == 200, r.text
    return str(r.json()["refresh_token"])


async def test_lost_rotation_response_is_retried_within_grace(market: Marketplace) -> None:
    """A reload that aborts an in-flight refresh must not log the user out."""
    client = market.client
    customer, _ = await market.register()
    first = await _login_tokens(client, customer["email"])
    rotated = await client.post("/api/v1/auth/refresh", json={"refresh_token": first})
    assert rotated.status_code == 200
    second = rotated.json()["refresh_token"]

    # The browser never stored `second` and retries with the old cookie.
    retry = await client.post("/api/v1/auth/refresh", json={"refresh_token": first})

    assert retry.status_code == 200, retry.text
    third = retry.json()["refresh_token"]
    assert third not in (first, second)
    # The session family is intact: the newest token keeps working.
    assert (
        await client.post("/api/v1/auth/refresh", json={"refresh_token": third})
    ).status_code == 200


async def test_logged_out_token_gets_no_grace(market: Marketplace) -> None:
    client = market.client
    customer, _ = await market.register()
    login = await client.post(
        "/api/v1/auth/login", json={"email": customer["email"], "password": PASSWORD}
    )
    token = login.json()["refresh_token"]
    out = await client.post(
        "/api/v1/auth/logout",
        json={"refresh_token": token},
        headers=auth(login.json()["access_token"]),
    )
    assert out.status_code in (200, 204), out.text

    again = await client.post("/api/v1/auth/refresh", json={"refresh_token": token})

    assert again.status_code == 401


async def test_stale_reuse_still_revokes_the_family(market: Marketplace) -> None:
    client = market.client
    customer, _ = await market.register()
    first = await _login_tokens(client, customer["email"])
    second = (await client.post("/api/v1/auth/refresh", json={"refresh_token": first})).json()[
        "refresh_token"
    ]
    age_refresh_rotation(first, seconds=settings.REFRESH_REUSE_GRACE_SECONDS + 5)

    reuse = await client.post("/api/v1/auth/refresh", json={"refresh_token": first})

    assert reuse.status_code == 401
    assert (
        await client.post("/api/v1/auth/refresh", json={"refresh_token": second})
    ).status_code == 401
