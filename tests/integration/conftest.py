"""Shared fixtures for integration tests (real Postgres + Redis, mock payments).

Each test gets its own vendor, service and customers, so tests never share
calendar slots and can run in any order against one database.
"""

from __future__ import annotations

import uuid
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from datetime import datetime, timedelta, timezone
from typing import Any

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import func, select, update

from app.core.redis import close_redis_client
from app.core.security import hash_password
from app.db.session import engine
from app.db.sync_session import sync_session
from app.main import app
from app.modules.auth.models import User, UserRole, UserStatus
from app.modules.bookings.models import Booking
from app.modules.ledger.models import LedgerEntry

PASSWORD = "Passw0rd123!"


def unique_email(prefix: str) -> str:
    return f"{prefix}-{uuid.uuid4().hex[:10]}@marketplace.dev"


def auth(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def ledger_balance(booking_id: str | uuid.UUID) -> int:
    with sync_session() as session:
        return session.execute(
            select(func.coalesce(func.sum(LedgerEntry.amount_minor), 0)).where(
                LedgerEntry.booking_id == uuid.UUID(str(booking_id))
            )
        ).scalar_one()


def ledger_entries(booking_id: str | uuid.UUID) -> list[tuple[str, int]]:
    with sync_session() as session:
        rows = session.execute(
            select(LedgerEntry.entry_type, LedgerEntry.amount_minor)
            .where(LedgerEntry.booking_id == uuid.UUID(str(booking_id)))
            .order_by(LedgerEntry.id)
        ).all()
    return [(t.value, a) for t, a in rows]


def move_booking_to_past(booking_id: str | uuid.UUID, *, hours_ago: int = 3) -> None:
    """Time-travel a booking so it has already ended (for completion tests)."""
    with sync_session() as session:
        booking = session.get(Booking, uuid.UUID(str(booking_id)))
        assert booking is not None
        duration = booking.ends_at - booking.starts_at
        # Spread bookings out so moved bookings never overlap each other.
        offset = timedelta(hours=hours_ago, minutes=uuid.uuid4().int % 10_000)
        starts = datetime.now(timezone.utc) - offset - duration
        session.execute(
            update(Booking)
            .where(Booking.id == booking.id)
            .values(starts_at=starts, ends_at=starts + duration)
        )
        session.commit()


def age_refresh_rotation(raw_token: str, *, seconds: int = 3600) -> None:
    """Pretend a refresh token was rotated long ago (outside the reuse grace)."""
    from app.core.security import hash_refresh_token
    from app.modules.auth.models import RefreshToken

    with sync_session() as session:
        session.execute(
            update(RefreshToken)
            .where(RefreshToken.token_hash == hash_refresh_token(raw_token))
            .values(revoked_at=datetime.now(timezone.utc) - timedelta(seconds=seconds))
        )
        session.commit()


def create_admin() -> tuple[str, str]:
    email = unique_email("admin")
    with sync_session() as session:
        session.add(
            User(
                email=email,
                password_hash=hash_password(PASSWORD),
                full_name="Integration Admin",
                role=UserRole.ADMIN,
                status=UserStatus.ACTIVE,
            )
        )
        session.commit()
    return email, PASSWORD


@dataclass
class Marketplace:
    client: httpx.AsyncClient
    admin_token: str = ""
    vendor: dict[str, Any] = field(default_factory=dict)
    vendor_token: str = ""
    service: dict[str, Any] = field(default_factory=dict)
    slots: list[str] = field(default_factory=list)

    async def register(self, *, role: str = "CUSTOMER", prefix: str = "customer") -> tuple:
        r = await self.client.post(
            "/api/v1/auth/register",
            json={
                "email": unique_email(prefix),
                "password": PASSWORD,
                "full_name": f"{prefix} user",
                "role": role,
            },
        )
        assert r.status_code == 201, r.text
        return r.json()["user"], r.json()["access_token"]

    async def book(self, token: str, slot: str | None = None) -> httpx.Response:
        slot = slot or self.slots.pop(0)
        return await self.client.post(
            "/api/v1/bookings",
            json={"service_id": self.service["id"], "starts_at": slot},
            headers=auth(token),
        )

    async def paid_booking(self, token: str) -> dict[str, Any]:
        r = await self.book(token)
        assert r.status_code == 201, r.text
        booking = r.json()
        paid = await self.client.post(
            f"/api/v1/bookings/{booking['id']}/mock-pay", headers=auth(token)
        )
        assert paid.status_code == 200, paid.text
        assert paid.json()["status"] == "CONFIRMED"
        return paid.json()

    async def webhook(self, event_type: str, obj: dict[str, Any]) -> dict[str, Any]:
        event = {"id": f"evt_{uuid.uuid4().hex}", "type": event_type, "data": {"object": obj}}
        r = await self.client.post("/webhooks/stripe", json=event)
        assert r.status_code == 200, r.text
        return event

    async def get_booking(self, booking_id: str, token: str) -> dict[str, Any]:
        r = await self.client.get(f"/api/v1/bookings/{booking_id}", headers=auth(token))
        assert r.status_code == 200, r.text
        return r.json()


@pytest_asyncio.fixture
async def client() -> AsyncIterator[httpx.AsyncClient]:
    transport = httpx.ASGITransport(app=app)
    async with httpx.AsyncClient(
        transport=transport, base_url="http://test", timeout=30
    ) as http_client:
        yield http_client
    # Pooled asyncpg/redis connections are bound to this test's event loop.
    await engine.dispose()
    await close_redis_client()


@pytest_asyncio.fixture
async def market(client: httpx.AsyncClient) -> Marketplace:
    """An approved, payout-enabled vendor with one service and open slots."""
    m = Marketplace(client=client)
    admin_email, admin_password = create_admin()
    r = await client.post(
        "/api/v1/auth/login", json={"email": admin_email, "password": admin_password}
    )
    assert r.status_code == 200, r.text
    m.admin_token = r.json()["access_token"]

    m.vendor, m.vendor_token = await m.register(role="VENDOR", prefix="vendor")
    r = await client.post(
        f"/api/v1/admin/vendors/{m.vendor['id']}/approve", headers=auth(m.admin_token)
    )
    assert r.status_code == 200, r.text
    r = await client.post("/api/v1/vendors/me/mock-onboard", headers=auth(m.vendor_token))
    assert r.status_code == 200, r.text

    r = await client.post(
        "/api/v1/services",
        headers=auth(m.vendor_token),
        json={
            "category": "Tutoring",
            "title": "Integration maths session",
            "description": "A focused algebra session.",
            "duration_minutes": 60,
            "price_minor": 50_000,
            "currency": "INR",
        },
    )
    assert r.status_code == 201, r.text
    m.service = r.json()

    # Vendor in India (UTC+5:30), all day every day: exercises the timezone
    # path that used to list slots it then refused to book.
    r = await client.put(
        "/api/v1/vendors/me/availability",
        headers=auth(m.vendor_token),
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
    assert r.status_code == 200, r.text

    date_from = datetime.now(timezone.utc) + timedelta(days=2)
    r = await client.get(
        f"/api/v1/vendors/{m.vendor['id']}/slots",
        params={
            "service_id": m.service["id"],
            "from": date_from.isoformat(),
            "to": (date_from + timedelta(days=5)).isoformat(),
        },
    )
    assert r.status_code == 200, r.text
    # Non-overlapping 60-minute slots (the step is 30 minutes).
    m.slots = [s["start"] for s in r.json()["slots"]][::2]
    assert len(m.slots) > 20
    return m


pytestmark = pytest.mark.integration
