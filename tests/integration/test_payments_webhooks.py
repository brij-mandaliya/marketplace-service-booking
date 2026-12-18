"""Webhook-driven payment lifecycle: confirmation, late/duplicate payments,
amount mismatches, out-of-order events and external refunds."""

from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import select, update

from app.db.sync_session import sync_session
from app.modules.bookings.models import Booking, BookingStatus
from app.modules.payments.models import Payment, PaymentStatus, Refund, RefundStatus
from app.workers.tasks_bookings import expire_stale_bookings
from tests.integration.conftest import Marketplace, auth, ledger_balance, ledger_entries

pytestmark = pytest.mark.integration

PRICE = 50_000


def payments_for(booking_id: str) -> list[Payment]:
    with sync_session() as session:
        return list(
            session.execute(
                select(Payment)
                .where(Payment.booking_id == uuid.UUID(booking_id))
                .order_by(Payment.created_at)
            ).scalars()
        )


def refunds_for(booking_id: str) -> list[Refund]:
    with sync_session() as session:
        return list(
            session.execute(
                select(Refund).where(Refund.booking_id == uuid.UUID(booking_id))
            ).scalars()
        )


def completed_obj(booking_id: str, session_id: str, **overrides: object) -> dict:
    obj = {
        "id": session_id,
        "object": "checkout.session",
        "payment_status": "paid",
        "payment_intent": f"pi_{uuid.uuid4().hex[:20]}",
        "amount_total": PRICE,
        "currency": "inr",
        "metadata": {"booking_id": booking_id},
    }
    obj.update(overrides)
    return obj


async def _pending_booking(market: Marketplace) -> tuple[dict, str, str]:
    _customer, token = await market.register()
    r = await market.book(token)
    assert r.status_code == 201, r.text
    booking = r.json()
    session_id = payments_for(booking["id"])[0].checkout_session_id
    assert session_id
    return booking, token, session_id


async def test_checkout_completed_confirms_and_records_charge(market: Marketplace) -> None:
    booking, token, session_id = await _pending_booking(market)
    obj = completed_obj(booking["id"], session_id)

    await market.webhook("checkout.session.completed", obj)

    assert (await market.get_booking(booking["id"], token))["status"] == "CONFIRMED"
    assert ledger_entries(booking["id"]) == [("CHARGE", PRICE)]

    # Stripe re-sends the same checkout under a new event id: no double count.
    await market.webhook("checkout.session.completed", obj)
    assert ledger_entries(booking["id"]) == [("CHARGE", PRICE)]


async def test_late_payment_after_expiry_is_refunded_and_ledger_balances(
    market: Marketplace,
) -> None:
    booking, token, session_id = await _pending_booking(market)
    with sync_session() as session:
        session.execute(
            update(Booking)
            .where(Booking.id == uuid.UUID(booking["id"]))
            .values(expires_at=datetime.now(timezone.utc) - timedelta(minutes=1))
        )
        session.commit()
    assert expire_stale_bookings() >= 1

    await market.webhook("checkout.session.completed", completed_obj(booking["id"], session_id))

    assert (await market.get_booking(booking["id"], token))["status"] == "EXPIRED"
    refunds = refunds_for(booking["id"])
    assert [(r.status, r.amount_minor) for r in refunds] == [(RefundStatus.SUCCEEDED, PRICE)]
    # The CHARGE is recorded before the REFUND, so the books balance to zero
    # (previously only the refund was written and the ledger went negative).
    assert ledger_entries(booking["id"]) == [("CHARGE", PRICE), ("REFUND", -PRICE)]
    assert ledger_balance(booking["id"]) == 0


async def test_duplicate_payment_refunds_the_second_charge_only(market: Marketplace) -> None:
    booking, token, first_session = await _pending_booking(market)

    # The customer restarts checkout: the first session is superseded.
    r = await market.client.post(f"/api/v1/bookings/{booking['id']}/checkout", headers=auth(token))
    assert r.status_code == 200, r.text
    second_session = r.json()["provider_session_id"]
    first, second = payments_for(booking["id"])
    assert first.status == PaymentStatus.FAILED  # expired at the provider
    assert second.checkout_session_id == second_session

    # Both sessions were nevertheless paid (e.g. the expiry raced the payment).
    first_obj = completed_obj(booking["id"], first_session)
    second_obj = completed_obj(booking["id"], second_session)
    await market.webhook("checkout.session.completed", first_obj)
    await market.webhook("checkout.session.completed", second_obj)

    assert (await market.get_booking(booking["id"], token))["status"] == "CONFIRMED"
    first, second = payments_for(booking["id"])
    assert first.status == PaymentStatus.SUCCEEDED
    assert first.payment_intent_id == first_obj["payment_intent"]
    assert second.status == PaymentStatus.REFUNDED
    refunds = refunds_for(booking["id"])
    # The refund targets the *second* charge, never the one that paid for the booking.
    assert [(r.payment_id, r.status) for r in refunds] == [(second.id, RefundStatus.SUCCEEDED)]
    assert ledger_balance(booking["id"]) == PRICE


async def test_amount_mismatch_is_not_confirmed_and_is_refunded(market: Marketplace) -> None:
    booking, token, session_id = await _pending_booking(market)

    await market.webhook(
        "checkout.session.completed",
        completed_obj(booking["id"], session_id, amount_total=100),
    )

    assert (await market.get_booking(booking["id"], token))["status"] == "PENDING_PAYMENT"
    assert [(r.amount_minor, r.status) for r in refunds_for(booking["id"])] == [
        (100, RefundStatus.SUCCEEDED)
    ]
    assert ledger_balance(booking["id"]) == 0


async def test_out_of_order_failure_does_not_regress_a_captured_payment(
    market: Marketplace,
) -> None:
    booking, _token, session_id = await _pending_booking(market)
    obj = completed_obj(booking["id"], session_id)
    await market.webhook("checkout.session.completed", obj)

    await market.webhook(
        "payment_intent.payment_failed",
        {
            "id": obj["payment_intent"],
            "metadata": {"booking_id": booking["id"]},
            "last_payment_error": {"message": "card declined"},
        },
    )

    assert payments_for(booking["id"])[0].status == PaymentStatus.SUCCEEDED


async def test_refund_made_in_stripe_dashboard_is_recorded(market: Marketplace) -> None:
    booking, _token, session_id = await _pending_booking(market)
    obj = completed_obj(booking["id"], session_id)
    await market.webhook("checkout.session.completed", obj)

    refunded = {
        "id": f"ch_{uuid.uuid4().hex[:16]}",
        "payment_intent": obj["payment_intent"],
        "amount_refunded": 20_000,
        "refunds": {"data": [{"id": f"re_ext_{uuid.uuid4().hex[:12]}", "amount": 20_000}]},
    }
    await market.webhook("charge.refunded", refunded)
    await market.webhook("charge.refunded", refunded)  # redelivery: no duplicate

    refunds = refunds_for(booking["id"])
    assert [(r.amount_minor, r.status) for r in refunds] == [(20_000, RefundStatus.SUCCEEDED)]
    assert payments_for(booking["id"])[0].status == PaymentStatus.PARTIALLY_REFUNDED
    assert ledger_entries(booking["id"]) == [("CHARGE", PRICE), ("REFUND", -20_000)]


async def test_cancelling_an_unpaid_booking_closes_its_checkout(market: Marketplace) -> None:
    booking, token, _session_id = await _pending_booking(market)

    r = await market.client.post(
        f"/api/v1/bookings/{booking['id']}/cancel",
        json={"reason": "changed my mind"},
        headers=auth(token),
    )

    assert r.status_code == 200, r.text
    assert r.json()["status"] == "CANCELLED_BY_CUSTOMER"
    assert [p.status for p in payments_for(booking["id"])] == [PaymentStatus.FAILED]


async def test_customer_cancellation_refunds_per_policy(market: Marketplace) -> None:
    _customer, token = await market.register()
    booking = await market.paid_booking(token)

    r = await market.client.post(
        f"/api/v1/bookings/{booking['id']}/cancel", json={"reason": "sick"}, headers=auth(token)
    )

    assert r.status_code == 200, r.text
    # Booked >24h ahead: full refund, executed by the worker after commit.
    assert r.json()["status"] == "REFUNDED"
    assert [(x.amount_minor, x.status) for x in refunds_for(booking["id"])] == [
        (PRICE, RefundStatus.SUCCEEDED)
    ]
    assert ledger_balance(booking["id"]) == 0


async def test_booking_list_includes_payment_status(market: Marketplace) -> None:
    _customer, token = await market.register()
    paid = await market.paid_booking(token)
    pending = (await market.book(token)).json()

    r = await market.client.get("/api/v1/bookings", headers=auth(token))

    assert r.status_code == 200, r.text
    by_id = {b["id"]: b for b in r.json()["items"]}
    assert by_id[paid["id"]]["payment_status"] == "SUCCEEDED"
    assert by_id[pending["id"]]["payment_status"] == "CREATED"
    assert by_id[paid["id"]]["service_title"] == market.service["title"]
    assert by_id[paid["id"]]["status"] == BookingStatus.CONFIRMED.value
