"""Scheduled jobs and the remaining webhook handlers."""

from __future__ import annotations

import asyncio
import uuid

import pytest
from sqlalchemy import select

from app.db.sync_session import sync_session
from app.modules.bookings.models import Booking, BookingStatus
from app.modules.payments.models import Payment, PaymentStatus, Transfer, TransferStatus
from app.modules.vendors.models import OnboardingStatus, VendorProfile
from app.workers.tasks_bookings import auto_complete_bookings
from tests.integration.conftest import Marketplace, ledger_balance, move_booking_to_past

pytestmark = pytest.mark.integration


def _vendor(vendor_id: str) -> VendorProfile:
    with sync_session() as session:
        vendor = session.get(VendorProfile, uuid.UUID(vendor_id))
        assert vendor is not None
        return vendor


async def test_auto_complete_pays_out_bookings_past_the_grace_period(
    market: Marketplace,
) -> None:
    _c, token = await market.register()
    booking = await market.paid_booking(token)
    move_booking_to_past(booking["id"], hours_ago=6)

    assert await asyncio.to_thread(auto_complete_bookings) >= 1

    with sync_session() as session:
        stored = session.get(Booking, uuid.UUID(booking["id"]))
        transfer = session.execute(
            select(Transfer).where(Transfer.booking_id == uuid.UUID(booking["id"]))
        ).scalar_one()
    assert stored is not None and stored.status == BookingStatus.COMPLETED
    assert transfer.status == TransferStatus.CREATED
    assert ledger_balance(booking["id"]) == 0
    # Running again is a no-op for this booking.
    await asyncio.to_thread(auto_complete_bookings)
    assert ledger_balance(booking["id"]) == 0


async def test_expired_checkout_marks_payment_failed(market: Marketplace) -> None:
    _c, token = await market.register()
    booking = (await market.book(token)).json()
    with sync_session() as session:
        payment = session.execute(
            select(Payment).where(Payment.booking_id == uuid.UUID(booking["id"]))
        ).scalar_one()

    await market.webhook("checkout.session.expired", {"id": payment.checkout_session_id})

    with sync_session() as session:
        assert session.get(Payment, payment.id).status == PaymentStatus.FAILED


async def test_connect_account_events_update_vendor_payout_state(market: Marketplace) -> None:
    account = _vendor(market.vendor["id"]).stripe_account_id
    await market.webhook(
        "account.updated",
        {"id": account, "payouts_enabled": False, "requirements": {"disabled_reason": "x"}},
    )
    vendor = _vendor(market.vendor["id"])
    assert not vendor.payouts_enabled
    assert vendor.onboarding_status == OnboardingStatus.RESTRICTED

    await market.webhook(
        "account.updated", {"id": account, "payouts_enabled": True, "details_submitted": True}
    )
    assert _vendor(market.vendor["id"]).onboarding_status == OnboardingStatus.ACTIVE

    await market.webhook("account.application.deauthorized", {"id": account})
    vendor = _vendor(market.vendor["id"])
    assert not vendor.payouts_enabled
    assert vendor.onboarding_status == OnboardingStatus.RESTRICTED


async def test_transfer_created_webhook_is_idempotent_with_the_worker(
    market: Marketplace,
) -> None:
    _c, token = await market.register()
    booking = await market.paid_booking(token)
    move_booking_to_past(booking["id"])
    r = await market.client.post(
        f"/api/v1/bookings/{booking['id']}/complete",
        headers={"Authorization": f"Bearer {market.vendor_token}"},
    )
    assert r.status_code == 200, r.text
    with sync_session() as session:
        transfer = session.execute(
            select(Transfer).where(Transfer.booking_id == uuid.UUID(booking["id"]))
        ).scalar_one()

    # Stripe also notifies us about the transfer the worker created.
    await market.webhook(
        "transfer.created",
        {
            "id": transfer.provider_transfer_id,
            "amount": transfer.amount_minor,
            "metadata": {"booking_id": booking["id"]},
        },
    )

    assert ledger_balance(booking["id"]) == 0
