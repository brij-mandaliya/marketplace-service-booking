from __future__ import annotations

import uuid
from collections.abc import Callable
from datetime import datetime, timezone
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.errors import PermanentError
from app.core.logging import get_logger
from app.modules.audit.service import write_audit
from app.modules.bookings.models import Booking, BookingStatus
from app.modules.ledger.models import LedgerEntryType
from app.modules.ledger.service import write_entry_sync
from app.modules.payments.models import (
    Payment,
    PaymentStatus,
    Refund,
    RefundStatus,
    Transfer,
    TransferStatus,
)
from app.modules.vendors.models import OnboardingStatus, VendorProfile
from app.workers.enqueue import enqueue_after_commit

logger = get_logger("webhooks")

# Payment statuses that mean money was captured at some point. A late or
# out-of-order "failed" event must never move a payment out of these.
_CAPTURED = (
    PaymentStatus.SUCCEEDED,
    PaymentStatus.PARTIALLY_REFUNDED,
    PaymentStatus.REFUNDED,
)


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _booking_id(data: dict[str, Any]) -> uuid.UUID | None:
    raw = (data.get("metadata") or {}).get("booking_id")
    if not raw:
        return None
    try:
        return uuid.UUID(str(raw))
    except ValueError:
        return None


def _latest_payment(session: Session, booking_id: uuid.UUID) -> Payment | None:
    return session.execute(
        select(Payment)
        .where(Payment.booking_id == booking_id)
        .order_by(Payment.created_at.desc())
        .limit(1)
    ).scalar_one_or_none()


def _payment_for_checkout(
    session: Session, *, booking: Booking, checkout_session_id: str | None
) -> Payment:
    """Find the payment row for *this* checkout session.

    A booking can have several checkout sessions (the customer may restart
    checkout). Matching on "latest payment" would attribute a charge to the
    wrong attempt, so we match on the session id and create a row for an
    unknown session rather than guess.
    """
    if checkout_session_id:
        payment = session.execute(
            select(Payment)
            .where(Payment.checkout_session_id == checkout_session_id)
            .with_for_update()
        ).scalar_one_or_none()
        if payment is not None:
            if payment.booking_id != booking.id:
                raise PermanentError(
                    f"checkout session {checkout_session_id} belongs to another booking"
                )
            return payment
    else:
        latest = _latest_payment(session, booking.id)
        if latest is not None:
            return latest

    payment = Payment(
        booking_id=booking.id,
        provider="stripe",
        checkout_session_id=checkout_session_id,
        amount_minor=booking.price_minor,
        currency=booking.currency,
        status=PaymentStatus.CREATED,
        idempotency_key=f"webhook:checkout:{checkout_session_id or booking.id}",
    )
    session.add(payment)
    session.flush()
    return payment


def _queue_auto_refund(
    session: Session, *, booking: Booking, payment: Payment, reason: str
) -> None:
    existing = session.execute(
        select(Refund).where(
            Refund.payment_id == payment.id,
            Refund.status.in_((RefundStatus.PENDING, RefundStatus.SUCCEEDED)),
        )
    ).first()
    if existing is not None:
        return
    refund = Refund(
        payment_id=payment.id,
        booking_id=booking.id,
        amount_minor=payment.amount_minor,
        reason=reason,
        status=RefundStatus.PENDING,
        idempotency_key=f"auto-refund:booking:{booking.id}:{payment.id}",
    )
    session.add(refund)
    session.flush()
    write_audit(
        session,
        action="refund.auto_requested",
        entity="booking",
        entity_id=str(booking.id),
        details={"amount_minor": payment.amount_minor, "reason": reason},
    )
    from app.workers.tasks_payments import refund_booking

    enqueue_after_commit(session, refund_booking, str(refund.id))


# ---------------------------------------------------------------------------
# Handlers
# ---------------------------------------------------------------------------
def handle_checkout_completed(session: Session, event: dict[str, Any]) -> None:
    data = event["data"]["object"]
    if data.get("payment_status") not in (None, "paid", "no_payment_required"):
        # Delayed payment methods confirm on async_payment_succeeded.
        return

    booking_id = _booking_id(data)
    if booking_id is None:
        raise PermanentError("checkout session is missing booking_id metadata")

    booking = session.get(Booking, booking_id, with_for_update=True)
    if booking is None:
        raise PermanentError(f"unknown booking {booking_id}")

    payment = _payment_for_checkout(session, booking=booking, checkout_session_id=data.get("id"))
    if payment.status in _CAPTURED:
        # Idempotent replay: this checkout was already applied.
        return

    amount_total = data.get("amount_total")
    currency = (data.get("currency") or booking.currency).upper()
    charged = int(amount_total) if amount_total is not None else payment.amount_minor
    mismatch = charged != booking.price_minor or currency != booking.currency.upper()

    payment.status = PaymentStatus.SUCCEEDED
    payment.payment_intent_id = data.get("payment_intent") or data.get("id")
    payment.amount_minor = charged
    payment.currency = currency
    session.flush()

    # Money arrived, whatever happens to the booking next: record it. Any
    # refund below is then balanced against this CHARGE in the ledger.
    write_entry_sync(
        session,
        booking_id=booking.id,
        vendor_id=booking.vendor_id,
        entry_type=LedgerEntryType.CHARGE,
        amount_minor=charged,
        currency=currency,
        reference_id=payment.payment_intent_id,
    )

    if mismatch:
        logger.error(
            "payment.amount_mismatch",
            booking_id=str(booking.id),
            expected=booking.price_minor,
            expected_currency=booking.currency,
            received=charged,
            received_currency=currency,
        )
        write_audit(
            session,
            action="payment.amount_mismatch",
            entity="booking",
            entity_id=str(booking.id),
            details={
                "expected_minor": booking.price_minor,
                "received_minor": charged,
                "currency": currency,
            },
        )
        _queue_auto_refund(
            session,
            booking=booking,
            payment=payment,
            reason="Charged amount did not match the booking price",
        )
        return

    if booking.status != BookingStatus.PENDING_PAYMENT:
        # Expired, cancelled, or already paid through another checkout
        # session while the customer was paying: refund this charge in full.
        _queue_auto_refund(
            session,
            booking=booking,
            payment=payment,
            reason=(
                "Duplicate payment for an already confirmed booking"
                if booking.status == BookingStatus.CONFIRMED
                else "Payment captured after booking expired or was cancelled"
            ),
        )
        return

    booking.status = BookingStatus.CONFIRMED
    booking.expires_at = None
    session.flush()

    from app.workers.tasks_email import send_booking_email

    enqueue_after_commit(
        session, send_booking_email, str(booking.customer_id), "booking_confirmed", str(booking.id)
    )
    logger.info("booking.confirmed", booking_id=str(booking.id))


def handle_checkout_expired(session: Session, event: dict[str, Any]) -> None:
    data = event["data"]["object"]
    session_id = data.get("id")
    if not session_id:
        return
    payment = session.execute(
        select(Payment).where(Payment.checkout_session_id == session_id)
    ).scalar_one_or_none()
    if payment is not None and payment.status == PaymentStatus.CREATED:
        payment.status = PaymentStatus.FAILED
        payment.failure_reason = "Checkout session expired"


def handle_payment_failed(session: Session, event: dict[str, Any]) -> None:
    data = event["data"]["object"]
    intent_id = data.get("id")
    booking_id = _booking_id(data)
    payment = None
    if intent_id:
        payment = session.execute(
            select(Payment).where(Payment.payment_intent_id == intent_id)
        ).scalar_one_or_none()
    if payment is None and booking_id is not None:
        payment = _latest_payment(session, booking_id)
    if payment is None or payment.status != PaymentStatus.CREATED:
        # Never regress a captured or already-failed payment because of an
        # out-of-order event.
        return
    error = (data.get("last_payment_error") or {}).get("message")
    payment.status = PaymentStatus.FAILED
    payment.failure_reason = (error or "Payment failed")[:2000]


def handle_account_updated(session: Session, event: dict[str, Any]) -> None:
    data = event["data"]["object"]
    account_id = data.get("id")
    if not account_id:
        return
    vendor = session.execute(
        select(VendorProfile).where(VendorProfile.stripe_account_id == account_id)
    ).scalar_one_or_none()
    if vendor is None:
        return
    vendor.payouts_enabled = bool(data.get("payouts_enabled"))
    if (data.get("requirements") or {}).get("disabled_reason"):
        vendor.onboarding_status = OnboardingStatus.RESTRICTED
    elif vendor.payouts_enabled and data.get("details_submitted"):
        vendor.onboarding_status = OnboardingStatus.ACTIVE
    elif data.get("details_submitted"):
        vendor.onboarding_status = OnboardingStatus.INCOMPLETE
    else:
        vendor.onboarding_status = OnboardingStatus.PENDING


def handle_transfer_created(session: Session, event: dict[str, Any]) -> None:
    data = event["data"]["object"]
    provider_transfer_id = data.get("id")
    amount = int(data.get("amount") or 0)
    booking_id = _booking_id(data)

    transfer = None
    if provider_transfer_id:
        transfer = session.execute(
            select(Transfer).where(Transfer.provider_transfer_id == provider_transfer_id)
        ).scalar_one_or_none()
    if transfer is None and booking_id is not None:
        transfer = session.execute(
            select(Transfer).where(Transfer.booking_id == booking_id).with_for_update()
        ).scalar_one_or_none()
    if transfer is None:
        return

    transfer.provider_transfer_id = provider_transfer_id or transfer.provider_transfer_id
    if transfer.status != TransferStatus.REVERSED:
        transfer.status = TransferStatus.CREATED
    session.flush()

    booking = session.get(Booking, transfer.booking_id)
    if booking is None:
        return
    fee = booking.price_minor - transfer.amount_minor
    reference = provider_transfer_id or transfer.idempotency_key
    write_entry_sync(
        session,
        booking_id=booking.id,
        vendor_id=transfer.vendor_id,
        entry_type=LedgerEntryType.TRANSFER,
        amount_minor=-transfer.amount_minor,
        currency=booking.currency,
        reference_id=reference,
    )
    write_entry_sync(
        session,
        booking_id=booking.id,
        vendor_id=transfer.vendor_id,
        entry_type=LedgerEntryType.PLATFORM_FEE,
        amount_minor=-fee,
        currency=booking.currency,
        reference_id=reference,
    )
    if amount and amount != transfer.amount_minor:
        logger.warning(
            "transfer.amount_mismatch",
            expected=transfer.amount_minor,
            received=amount,
        )


def handle_charge_refunded(session: Session, event: dict[str, Any]) -> None:
    """Reconcile refunds reported by Stripe with our own refund rows.

    Refunds we initiated are owned by the ``refund_booking`` task, which
    records their ledger entries. Anything Stripe reports beyond those (for
    example a refund issued from the Stripe dashboard) is recorded here as an
    external refund, with its own ledger entry, so the books stay correct.
    """
    data = event["data"]["object"]
    payment_intent = data.get("payment_intent")
    if not payment_intent:
        return
    payment = session.execute(
        select(Payment).where(Payment.payment_intent_id == payment_intent).with_for_update()
    ).scalar_one_or_none()
    if payment is None:
        return
    booking = session.get(Booking, payment.booking_id, with_for_update=True)
    if booking is None:
        return

    refunds = list(session.execute(select(Refund).where(Refund.payment_id == payment.id)).scalars())
    accounted = sum(
        r.amount_minor
        for r in refunds
        if r.status in (RefundStatus.PENDING, RefundStatus.SUCCEEDED)
    )
    amount_refunded = int(data.get("amount_refunded") or 0)
    external = amount_refunded - accounted

    if external > 0:
        known_ids = {r.provider_refund_id for r in refunds if r.provider_refund_id}
        stripe_refunds = ((data.get("refunds") or {}).get("data")) or []
        provider_refund_id = next(
            (r.get("id") for r in stripe_refunds if r.get("id") and r.get("id") not in known_ids),
            None,
        )
        key = f"external-refund:{data.get('id') or payment_intent}:{amount_refunded}"
        external_refund = Refund(
            payment_id=payment.id,
            booking_id=booking.id,
            amount_minor=external,
            reason="Refunded outside the platform (Stripe dashboard or API)",
            status=RefundStatus.SUCCEEDED,
            provider_refund_id=provider_refund_id,
            idempotency_key=key,
        )
        session.add(external_refund)
        session.flush()
        refunds.append(external_refund)
        write_entry_sync(
            session,
            booking_id=booking.id,
            vendor_id=booking.vendor_id,
            entry_type=LedgerEntryType.REFUND,
            amount_minor=-external,
            currency=payment.currency,
            reference_id=provider_refund_id or key,
        )
        write_audit(
            session,
            action="refund.external_recorded",
            entity="booking",
            entity_id=str(booking.id),
            details={"amount_minor": external, "provider_refund_id": provider_refund_id},
        )
        logger.warning(
            "refund.external_recorded", booking_id=str(booking.id), amount_minor=external
        )

    succeeded = sum(r.amount_minor for r in refunds if r.status == RefundStatus.SUCCEEDED)
    if succeeded >= payment.amount_minor:
        payment.status = PaymentStatus.REFUNDED
    elif succeeded > 0:
        payment.status = PaymentStatus.PARTIALLY_REFUNDED

    if succeeded > 0 and booking.status in (
        BookingStatus.CANCELLED_BY_CUSTOMER,
        BookingStatus.CANCELLED_BY_VENDOR,
    ):
        booking.status = BookingStatus.REFUNDED


def handle_account_deauthorized(session: Session, event: dict[str, Any]) -> None:
    data = event["data"]["object"]
    account_id = data.get("id")
    if not account_id:
        return
    vendor = session.execute(
        select(VendorProfile).where(VendorProfile.stripe_account_id == account_id)
    ).scalar_one_or_none()
    if vendor is None:
        return
    vendor.payouts_enabled = False
    vendor.onboarding_status = OnboardingStatus.RESTRICTED
    write_audit(
        session,
        action="vendor.deauthorized",
        entity="vendor",
        entity_id=str(vendor.user_id),
    )


HANDLERS: dict[str, Callable[[Session, dict[str, Any]], None]] = {
    "checkout.session.completed": handle_checkout_completed,
    "checkout.session.async_payment_succeeded": handle_checkout_completed,
    "checkout.session.expired": handle_checkout_expired,
    "payment_intent.payment_failed": handle_payment_failed,
    "account.updated": handle_account_updated,
    "transfer.created": handle_transfer_created,
    "charge.refunded": handle_charge_refunded,
    "account.application.deauthorized": handle_account_deauthorized,
}

__all__ = ["HANDLERS"]
