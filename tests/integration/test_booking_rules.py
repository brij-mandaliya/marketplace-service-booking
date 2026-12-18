"""Booking business rules: completion timing, concurrency, suspended vendors,
holding limits, payouts and timezone-correct slots."""

from __future__ import annotations

import asyncio
import uuid
from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select, update

from app.db.sync_session import sync_session
from app.modules.payments.models import Refund, Transfer, TransferStatus
from app.modules.vendors.models import VendorProfile
from app.workers.tasks_payments import reconcile_pending_work
from tests.integration.conftest import (
    Marketplace,
    auth,
    ledger_balance,
    move_booking_to_past,
)

pytestmark = pytest.mark.integration


def transfer_for(booking_id: str) -> Transfer | None:
    with sync_session() as session:
        return session.execute(
            select(Transfer).where(Transfer.booking_id == uuid.UUID(booking_id))
        ).scalar_one_or_none()


def refund_count(booking_id: str) -> int:
    with sync_session() as session:
        return len(
            list(
                session.execute(
                    select(Refund.id).where(Refund.booking_id == uuid.UUID(booking_id))
                ).scalars()
            )
        )


async def test_vendor_cannot_complete_before_the_booking_ends(market: Marketplace) -> None:
    _c, token = await market.register()
    booking = await market.paid_booking(token)
    url = f"/api/v1/bookings/{booking['id']}/complete"

    early = await market.client.post(url, headers=auth(market.vendor_token))
    assert early.status_code == 409, early.text
    assert transfer_for(booking["id"]) is None

    move_booking_to_past(booking["id"])
    done = await market.client.post(url, headers=auth(market.vendor_token))
    assert done.status_code == 200, done.text
    assert done.json()["vendor_share_minor"] + done.json()["platform_fee_minor"] == 50_000
    transfer = transfer_for(booking["id"])
    assert transfer is not None and transfer.status == TransferStatus.CREATED
    assert ledger_balance(booking["id"]) == 0


async def test_concurrent_cancel_and_complete_cannot_both_succeed(market: Marketplace) -> None:
    _c, token = await market.register()
    booking = await market.paid_booking(token)
    move_booking_to_past(booking["id"])

    cancel, complete = await asyncio.gather(
        market.client.post(
            f"/api/v1/bookings/{booking['id']}/cancel",
            json={"reason": "race"},
            headers=auth(market.vendor_token),
        ),
        market.client.post(
            f"/api/v1/bookings/{booking['id']}/complete", headers=auth(market.vendor_token)
        ),
    )

    assert sorted([cancel.status_code, complete.status_code]) == [200, 409], (
        cancel.text,
        complete.text,
    )
    # Never both money movements for one booking.
    assert not (transfer_for(booking["id"]) is not None and refund_count(booking["id"]) > 0)


async def test_customer_cannot_hold_unlimited_unpaid_bookings(market: Marketplace) -> None:
    _c, token = await market.register()
    for _ in range(3):
        r = await market.book(token)
        assert r.status_code == 201, r.text

    fourth = await market.book(token)

    assert fourth.status_code == 409, fourth.text
    assert "unpaid" in fourth.json()["detail"]


async def test_suspended_vendor_services_are_hidden_and_unbookable(market: Marketplace) -> None:
    service_id = market.service["id"]
    listed = await market.client.get("/api/v1/services", params={"vendor_id": market.vendor["id"]})
    assert [s["id"] for s in listed.json()["items"]] == [service_id]

    r = await market.client.post(
        f"/api/v1/admin/vendors/{market.vendor['id']}/suspend", headers=auth(market.admin_token)
    )
    assert r.status_code == 200, r.text

    listed = await market.client.get("/api/v1/services", params={"vendor_id": market.vendor["id"]})
    assert listed.json()["items"] == []
    assert (await market.client.get(f"/api/v1/services/{service_id}")).status_code == 404
    admin_view = await market.client.get(
        f"/api/v1/services/{service_id}", headers=auth(market.admin_token)
    )
    assert admin_view.status_code == 200
    slots = await market.client.get(
        f"/api/v1/vendors/{market.vendor['id']}/slots", params={"service_id": service_id}
    )
    assert slots.status_code == 404
    _c, token = await market.register()
    assert (await market.book(token)).status_code == 404


async def test_transfer_waits_until_vendor_payouts_are_enabled(market: Marketplace) -> None:
    _c, token = await market.register()
    booking = await market.paid_booking(token)
    move_booking_to_past(booking["id"])
    vendor_id = uuid.UUID(market.vendor["id"])
    with sync_session() as session:
        session.execute(
            update(VendorProfile)
            .where(VendorProfile.user_id == vendor_id)
            .values(payouts_enabled=False)
        )
        session.commit()

    r = await market.client.post(
        f"/api/v1/bookings/{booking['id']}/complete", headers=auth(market.vendor_token)
    )
    assert r.status_code == 200, r.text
    transfer = transfer_for(booking["id"])
    assert transfer is not None and transfer.status == TransferStatus.PENDING  # not FAILED

    # The vendor finishes onboarding; the sweeper picks the transfer up.
    with sync_session() as session:
        session.execute(
            update(VendorProfile)
            .where(VendorProfile.user_id == vendor_id)
            .values(payouts_enabled=True)
        )
        session.execute(
            update(Transfer)
            .where(Transfer.id == transfer.id)
            .values(updated_at=datetime(2000, 1, 1, tzinfo=ZoneInfo("UTC")))
        )
        session.commit()
    await asyncio.to_thread(reconcile_pending_work)

    transfer = transfer_for(booking["id"])
    assert transfer is not None and transfer.status == TransferStatus.CREATED
    assert ledger_balance(booking["id"]) == 0


async def test_slots_before_utc_midnight_in_vendor_timezone_are_bookable(
    market: Marketplace,
) -> None:
    """Regression: for a UTC+5:30 vendor, early-morning local slots fall on the
    previous UTC day. They used to be listed but rejected with 409."""
    kolkata = ZoneInfo("Asia/Kolkata")
    early = [
        s
        for s in market.slots
        if datetime.fromisoformat(s).astimezone(kolkata).hour < 5
        and datetime.fromisoformat(s).astimezone(kolkata).date() != datetime.fromisoformat(s).date()
    ]
    assert early, "fixture should produce local early-morning slots"

    _c, token = await market.register()
    r = await market.book(token, early[0])

    assert r.status_code == 201, r.text


async def test_double_booking_the_same_slot_is_rejected(market: Marketplace) -> None:
    slot = market.slots[0]
    _a, token_a = await market.register()
    _b, token_b = await market.register()

    r1, r2 = await asyncio.gather(market.book(token_a, slot), market.book(token_b, slot))

    assert sorted([r1.status_code, r2.status_code]) == [201, 409], (r1.text, r2.text)


async def test_vendor_earnings_reflect_completed_payouts(market: Marketplace) -> None:
    _c, token = await market.register()
    booking = await market.paid_booking(token)
    move_booking_to_past(booking["id"])
    done = await market.client.post(
        f"/api/v1/bookings/{booking['id']}/complete", headers=auth(market.vendor_token)
    )
    assert done.status_code == 200, done.text

    r = await market.client.get("/api/v1/vendors/me/earnings", headers=auth(market.vendor_token))

    assert r.status_code == 200, r.text
    earnings = r.json()
    assert earnings["currency"] == "INR"
    assert earnings["paid_minor"] == done.json()["vendor_share_minor"]
    assert earnings["total_earned_minor"] == earnings["paid_minor"]
    assert earnings["completed_bookings"] == 1
