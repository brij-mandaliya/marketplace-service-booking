"""Recovery from lost task messages: stranded webhooks, stale in-flight events
and pending refunds are re-dispatched by the reconciliation sweeper."""

from __future__ import annotations

import asyncio
import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select, update

from app.db.sync_session import sync_session
from app.modules.bookings.models import Booking, BookingStatus
from app.modules.payments.models import Payment, Refund, RefundStatus
from app.modules.vendors.models import VendorProfile
from app.modules.webhooks.models import WebhookEvent, WebhookStatus
from app.workers.tasks_payments import purge_webhook_payloads, reconcile_pending_work
from tests.integration.conftest import Marketplace, ledger_balance

pytestmark = pytest.mark.integration

LONG_AGO = datetime(2000, 1, 1, tzinfo=timezone.utc)


def _vendor_account(vendor_id: str) -> str:
    with sync_session() as session:
        vendor = session.get(VendorProfile, uuid.UUID(vendor_id))
        assert vendor is not None and vendor.stripe_account_id
        return vendor.stripe_account_id


def _store_event(
    event_type: str, obj: dict, *, status: WebhookStatus, updated_at: datetime | None = None
) -> str:
    event_id = f"evt_{uuid.uuid4().hex}"
    with sync_session() as session:
        event = WebhookEvent(
            provider="mock",
            provider_event_id=event_id,
            event_type=event_type,
            payload={"id": event_id, "type": event_type, "data": {"object": obj}},
            status=status,
        )
        session.add(event)
        session.flush()
        if updated_at is not None:
            session.execute(
                update(WebhookEvent)
                .where(WebhookEvent.id == event.id)
                .values(updated_at=updated_at)
            )
        session.commit()
    return event_id


def _event_status(event_id: str) -> WebhookStatus:
    with sync_session() as session:
        return session.execute(
            select(WebhookEvent.status).where(WebhookEvent.provider_event_id == event_id)
        ).scalar_one()


def _restricted_account_event(account: str) -> dict:
    return {"id": account, "payouts_enabled": True, "details_submitted": True}


async def test_redelivery_reprocesses_an_event_stranded_in_received(market: Marketplace) -> None:
    """The broker was down on first delivery: the row exists but never ran.
    Stripe's redelivery must not be swallowed as a duplicate."""
    account = _vendor_account(market.vendor["id"])
    obj = _restricted_account_event(account)
    event_id = _store_event("account.updated", obj, status=WebhookStatus.RECEIVED)

    r = await market.client.post(
        "/webhooks/stripe",
        json={"id": event_id, "type": "account.updated", "data": {"object": obj}},
    )

    assert r.status_code == 200, r.text
    assert _event_status(event_id) == WebhookStatus.PROCESSED


async def test_sweeper_recovers_stale_events_but_leaves_in_flight_ones(
    market: Marketplace,
) -> None:
    account = _vendor_account(market.vendor["id"])
    obj = _restricted_account_event(account)
    stranded = _store_event(
        "account.updated", obj, status=WebhookStatus.RECEIVED, updated_at=LONG_AGO
    )
    dead_worker = _store_event(
        "account.updated", obj, status=WebhookStatus.PROCESSING, updated_at=LONG_AGO
    )
    in_flight = _store_event("account.updated", obj, status=WebhookStatus.PROCESSING)

    await asyncio.to_thread(reconcile_pending_work)

    assert _event_status(stranded) == WebhookStatus.PROCESSED
    assert _event_status(dead_worker) == WebhookStatus.PROCESSED
    # An event another worker is processing right now must not be reclaimed.
    assert _event_status(in_flight) == WebhookStatus.PROCESSING


async def test_sweeper_executes_a_refund_whose_task_was_lost(market: Marketplace) -> None:
    _c, token = await market.register()
    booking = await market.paid_booking(token)
    booking_id = uuid.UUID(booking["id"])
    with sync_session() as session:
        payment = session.execute(
            select(Payment).where(Payment.booking_id == booking_id)
        ).scalar_one()
        session.execute(
            update(Booking)
            .where(Booking.id == booking_id)
            .values(status=BookingStatus.CANCELLED_BY_CUSTOMER)
        )
        refund = Refund(
            payment_id=payment.id,
            booking_id=booking_id,
            amount_minor=payment.amount_minor,
            reason="lost task",
            status=RefundStatus.PENDING,
            idempotency_key=f"refund:test:{uuid.uuid4().hex}",
        )
        session.add(refund)
        session.flush()
        session.execute(update(Refund).where(Refund.id == refund.id).values(updated_at=LONG_AGO))
        session.commit()
        refund_id = refund.id

    counts = await asyncio.to_thread(reconcile_pending_work)

    assert counts["refunds"] >= 1
    with sync_session() as session:
        assert session.get(Refund, refund_id).status == RefundStatus.SUCCEEDED
        assert session.get(Booking, booking_id).status == BookingStatus.REFUNDED
    assert ledger_balance(booking_id) == 0


async def test_old_webhook_payloads_are_redacted(market: Marketplace) -> None:
    event_id = _store_event("account.updated", {"id": "acct_x"}, status=WebhookStatus.PROCESSED)
    with sync_session() as session:
        session.execute(
            update(WebhookEvent)
            .where(WebhookEvent.provider_event_id == event_id)
            .values(received_at=datetime.now(timezone.utc) - timedelta(days=400))
        )
        session.commit()

    assert await asyncio.to_thread(purge_webhook_payloads) >= 1

    with sync_session() as session:
        payload = session.execute(
            select(WebhookEvent.payload).where(WebhookEvent.provider_event_id == event_id)
        ).scalar_one()
    assert payload == {"redacted": True}
