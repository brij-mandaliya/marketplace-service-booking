from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timedelta, timezone

import httpx
import pytest
from sqlalchemy import func, select

from app.core.security import hash_password
from app.db.sync_session import sync_session
from app.main import app
from app.modules.auth.models import User, UserRole, UserStatus
from app.modules.ledger.models import LedgerEntry
from app.modules.webhooks.models import WebhookEvent
from tests.integration.conftest import age_refresh_rotation, move_booking_to_past

pytestmark = pytest.mark.integration


def _unique_email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}@marketplace.dev"


def _ensure_admin() -> tuple[str, str]:
    email = _unique_email("admin")
    password = "AdminPass123!"
    with sync_session() as session:
        user = User(
            email=email,
            password_hash=hash_password(password),
            full_name="Integration Admin",
            role=UserRole.ADMIN,
            status=UserStatus.ACTIVE,
        )
        session.add(user)
        session.commit()
    return email, password


async def _register(client: httpx.AsyncClient, *, role: str, prefix: str) -> tuple[dict, str]:
    email = _unique_email(prefix)
    password = "Passw0rd123!"
    r = await client.post(
        "/api/v1/auth/register",
        json={
            "email": email,
            "password": password,
            "full_name": f"{prefix} user",
            "role": role,
        },
    )
    assert r.status_code == 201, r.text
    return r.json()["user"], r.json()["access_token"]


def _auth(token: str) -> dict:
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_full_marketplace_flow() -> None:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(transport=transport, base_url="http://test", timeout=30) as client:
        health = await client.get("/health")
        assert health.status_code == 200, health.text

        # --- Users -----------------------------------------------------
        vendor, vendor_token = await _register(client, role="VENDOR", prefix="vendor")
        customer_a, token_a = await _register(client, role="CUSTOMER", prefix="customer-a")
        customer_b, token_b = await _register(client, role="CUSTOMER", prefix="customer-b")
        admin_email, admin_password = _ensure_admin()
        admin_login = await client.post(
            "/api/v1/auth/login",
            json={"email": admin_email, "password": admin_password},
        )
        assert admin_login.status_code == 200, admin_login.text
        admin_token = admin_login.json()["access_token"]

        # Admin approves the vendor.
        approve = await client.post(
            f"/api/v1/admin/vendors/{vendor['id']}/approve",
            headers=_auth(admin_token),
        )
        assert approve.status_code == 200, approve.text

        # Vendor enables payouts in mock mode.
        onboard = await client.post("/api/v1/vendors/me/mock-onboard", headers=_auth(vendor_token))
        assert onboard.status_code == 200, onboard.text
        assert onboard.json()["payouts_enabled"] is True

        # --- Catalog and availability ----------------------------------
        create_service = await client.post(
            "/api/v1/services",
            headers=_auth(vendor_token),
            json={
                "category": "Tutoring",
                "title": "Integration maths session",
                "description": "A focused algebra session.",
                "duration_minutes": 60,
                "price_minor": 50_000,
                "currency": "INR",
            },
        )
        assert create_service.status_code == 201, create_service.text
        service = create_service.json()

        availability = await client.put(
            "/api/v1/vendors/me/availability",
            headers=_auth(vendor_token),
            json={
                "rules": [
                    {
                        "weekday": weekday,
                        "start_time": "00:00:00",
                        "end_time": "23:59:00",
                        "timezone": "Asia/Kolkata",
                    }
                    for weekday in range(7)
                ]
            },
        )
        assert availability.status_code == 200, availability.text

        date_from = datetime.now(timezone.utc) + timedelta(days=2)
        date_to = date_from + timedelta(days=5)
        slots_resp = await client.get(
            f"/api/v1/vendors/{vendor['id']}/slots",
            params={
                "service_id": service["id"],
                "from": date_from.isoformat(),
                "to": date_to.isoformat(),
            },
        )
        assert slots_resp.status_code == 200, slots_resp.text
        slots = slots_resp.json()["slots"]
        assert len(slots) > 10
        slot = slots[0]["start"]

        # --- Concurrency: exactly one of two bookings wins -------------
        payload = {"service_id": service["id"], "starts_at": slot}
        r1, r2 = await asyncio.gather(
            client.post("/api/v1/bookings", json=payload, headers=_auth(token_a)),
            client.post("/api/v1/bookings", json=payload, headers=_auth(token_b)),
        )
        statuses = sorted([r1.status_code, r2.status_code])
        assert statuses == [201, 409], (r1.text, r2.text)

        winner = r1 if r1.status_code == 201 else r2
        winner_token = token_a if r1.status_code == 201 else token_b
        booking = winner.json()

        # --- Authorization: the other customer cannot read it ---------
        other_token = token_b if winner_token == token_a else token_a
        forbidden = await client.get(
            f"/api/v1/bookings/{booking['id']}", headers=_auth(other_token)
        )
        assert forbidden.status_code == 404

        # --- Payment confirmed via the mock webhook path ---------------
        paid = await client.post(
            f"/api/v1/bookings/{booking['id']}/mock-pay",
            headers=_auth(winner_token),
        )
        assert paid.status_code == 200, paid.text
        assert paid.json()["status"] == "CONFIRMED"

        # --- Completion, transfer, ledger invariant --------------------
        # A vendor may only complete a booking once it has ended.
        early = await client.post(
            f"/api/v1/bookings/{booking['id']}/complete",
            headers=_auth(vendor_token),
        )
        assert early.status_code == 409, early.text
        move_booking_to_past(booking["id"])
        completed = await client.post(
            f"/api/v1/bookings/{booking['id']}/complete",
            headers=_auth(vendor_token),
        )
        assert completed.status_code == 200, completed.text
        assert completed.json()["status"] == "COMPLETED"
        with sync_session() as session:
            balance = session.execute(
                select(func.coalesce(func.sum(LedgerEntry.amount_minor), 0)).where(
                    LedgerEntry.booking_id == uuid.UUID(booking["id"])
                )
            ).scalar_one()
        assert balance == 0, f"ledger does not balance: {balance}"

        # --- Refund flow on a second booking --------------------------
        refund_slot = slots[20]["start"]
        r3 = await client.post(
            "/api/v1/bookings",
            json={"service_id": service["id"], "starts_at": refund_slot},
            headers=_auth(token_a),
        )
        assert r3.status_code == 201, r3.text
        booking2 = r3.json()
        await client.post(f"/api/v1/bookings/{booking2['id']}/mock-pay", headers=_auth(token_a))
        cancelled = await client.post(
            f"/api/v1/bookings/{booking2['id']}/cancel",
            json={"reason": "integration test"},
            headers=_auth(token_a),
        )
        assert cancelled.status_code == 200, cancelled.text
        assert cancelled.json()["status"] == "REFUNDED"

        # --- Refresh-token reuse detection ----------------------------
        _user3, _ = await _register(client, role="CUSTOMER", prefix="rotate")
        # Registration already returns a refresh token; rotate it once.
        login3 = await client.post(
            "/api/v1/auth/login",
            json={
                "email": _user3["email"],
                "password": "Passw0rd123!",
            },
        )
        first_refresh = login3.json()["refresh_token"]
        rotated = await client.post("/api/v1/auth/refresh", json={"refresh_token": first_refresh})
        assert rotated.status_code == 200, rotated.text
        second_refresh = rotated.json()["refresh_token"]
        # Reuse after the benign-retry grace window is treated as theft.
        age_refresh_rotation(first_refresh)
        reuse = await client.post("/api/v1/auth/refresh", json={"refresh_token": first_refresh})
        assert reuse.status_code == 401
        after_reuse = await client.post(
            "/api/v1/auth/refresh", json={"refresh_token": second_refresh}
        )
        assert after_reuse.status_code == 401

        # --- Duplicate webhook is stored and processed once -----------
        event = {
            "id": f"evt_{uuid.uuid4().hex}",
            "type": "account.updated",
            "data": {"object": {"id": "acct_unknown", "payouts_enabled": False}},
        }
        first = await client.post("/webhooks/stripe", json=event)
        second = await client.post("/webhooks/stripe", json=event)
        assert first.status_code == 200 and second.status_code == 200
        with sync_session() as session:
            count = session.execute(
                select(func.count())
                .select_from(WebhookEvent)
                .where(WebhookEvent.provider_event_id == event["id"])
            ).scalar_one()
        assert count == 1

        # Sanity: admin views are reachable
        webhooks = await client.get("/api/v1/admin/webhooks", headers=_auth(admin_token))
        assert webhooks.status_code == 200
        audit = await client.get("/api/v1/admin/audit-logs", headers=_auth(admin_token))
        assert audit.status_code == 200

    from app.core.redis import close_redis_client
    from app.db.session import engine

    await engine.dispose()
    await close_redis_client()
