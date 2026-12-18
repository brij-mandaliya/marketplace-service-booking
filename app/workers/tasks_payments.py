from __future__ import annotations

import uuid
from datetime import datetime, timedelta, timezone

from celery import shared_task
from sqlalchemy import select, update

from app.core.config import settings
from app.core.errors import PaymentProviderError, TransientError
from app.core.logging import get_logger
from app.db.sync_session import sync_session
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
from app.modules.payments.service import get_payment_provider
from app.modules.vendors.models import VendorProfile
from app.modules.webhooks.handlers import HANDLERS
from app.modules.webhooks.models import WebhookEvent, WebhookStatus
from app.workers.async_utils import run_coroutine_sync

logger = get_logger("workers.payments")

MAX_ATTEMPTS = 8
TRANSFER_MAX_RETRIES = 6
REFUND_MAX_RETRIES = 5


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _mark_failure(event_id: uuid.UUID, *, transient: bool, error: str) -> None:
    with sync_session() as session:
        event = session.get(WebhookEvent, event_id, with_for_update=True)
        if event is None:
            session.commit()
            return
        event.last_error = error[:2000]
        event.attempts = max(event.attempts, 1)
        if event.attempts >= MAX_ATTEMPTS:
            event.status = WebhookStatus.DEAD
            logger.error("webhook.dead", event_id=str(event_id), error=error[:500])
        elif transient:
            event.status = WebhookStatus.RECEIVED
        else:
            event.status = WebhookStatus.FAILED
        session.commit()


@shared_task(
    bind=True,
    name="app.workers.tasks_payments.process_stripe_event",
    autoretry_for=(TransientError,),
    retry_backoff=True,
    retry_backoff_max=600,
    retry_jitter=True,
    max_retries=MAX_ATTEMPTS,
)
def process_stripe_event(self, provider_event_id: str) -> None:  # noqa: ANN001
    with sync_session() as session:
        event = session.execute(
            select(WebhookEvent)
            .where(WebhookEvent.provider_event_id == provider_event_id)
            .with_for_update()
        ).scalar_one_or_none()
        if event is None:
            logger.warning("webhook.missing", provider_event_id=provider_event_id)
            return
        if event.status not in (WebhookStatus.RECEIVED, WebhookStatus.FAILED):
            # PROCESSED: done. PROCESSING: another worker owns it (the sweeper
            # reclaims it if that worker died). DEAD: needs a human.
            return
        event.status = WebhookStatus.PROCESSING
        event.attempts += 1
        event_id = event.id
        event_type = event.event_type
        payload = event.payload
        session.commit()

    with sync_session() as session:
        event = session.get(WebhookEvent, event_id, with_for_update=True)
        if event is None:
            return
        handler = HANDLERS.get(event_type)
        try:
            if handler is not None:
                handler(session, payload)
            event.status = WebhookStatus.PROCESSED
            event.processed_at = _now()
            event.last_error = None
            session.commit()
            logger.info(
                "webhook.processed",
                provider_event_id=provider_event_id,
                event_type=event_type,
            )
        except TransientError as exc:
            session.rollback()
            _mark_failure(event_id, transient=True, error=repr(exc))
            raise
        except Exception as exc:  # noqa: BLE001 - persist and dead-letter
            session.rollback()
            _mark_failure(event_id, transient=False, error=repr(exc))
            logger.exception(
                "webhook.failed",
                provider_event_id=provider_event_id,
                event_type=event_type,
            )


def _captured_payment(session, booking_id: uuid.UUID) -> Payment | None:  # noqa: ANN001
    """The payment that paid for the booking (oldest captured, not refunded)."""
    return session.execute(
        select(Payment)
        .where(
            Payment.booking_id == booking_id,
            Payment.status.in_((PaymentStatus.SUCCEEDED, PaymentStatus.PARTIALLY_REFUNDED)),
        )
        .order_by(Payment.created_at.asc())
        .limit(1)
    ).scalar_one_or_none()


@shared_task(
    bind=True,
    name="app.workers.tasks_payments.create_transfer_for_booking",
    autoretry_for=(PaymentProviderError, TransientError),
    retry_backoff=True,
    retry_backoff_max=600,
    max_retries=TRANSFER_MAX_RETRIES,
)
def create_transfer_for_booking(self, transfer_id: str) -> None:  # noqa: ANN001
    with sync_session() as session:
        transfer = session.get(Transfer, uuid.UUID(transfer_id), with_for_update=True)
        if transfer is None or transfer.status in (
            TransferStatus.CREATED,
            TransferStatus.REVERSED,
        ):
            return
        booking = session.get(Booking, transfer.booking_id)
        vendor = session.get(VendorProfile, transfer.vendor_id)
        if booking is None or vendor is None:
            transfer.status = TransferStatus.FAILED
            session.commit()
            logger.error("transfer.missing_context", transfer_id=transfer_id)
            return
        if booking.status != BookingStatus.COMPLETED:
            transfer.status = TransferStatus.FAILED
            session.commit()
            logger.error(
                "transfer.booking_not_completed",
                transfer_id=transfer_id,
                booking_status=booking.status.value,
            )
            return
        if not vendor.stripe_account_id or not vendor.payouts_enabled:
            # Not a failure: the vendor can still finish onboarding. Leave the
            # transfer PENDING; the reconciliation sweeper retries it later.
            session.commit()
            logger.warning(
                "transfer.vendor_not_payable",
                transfer_id=transfer_id,
                has_account=bool(vendor.stripe_account_id),
                payouts_enabled=vendor.payouts_enabled,
            )
            return

        payment = _captured_payment(session, booking.id)
        provider = get_payment_provider()
        try:
            provider_transfer_id = run_coroutine_sync(
                provider.transfer_to_vendor(
                    booking_id=str(booking.id),
                    vendor_account_id=vendor.stripe_account_id,
                    amount_minor=transfer.amount_minor,
                    currency=booking.currency,
                    idempotency_key=transfer.idempotency_key,
                    payment_intent_id=payment.payment_intent_id if payment else None,
                )
            )
        except Exception as exc:
            final = self.request.retries >= TRANSFER_MAX_RETRIES
            if final:
                transfer.status = TransferStatus.FAILED
            session.commit()
            logger.warning(
                "transfer.failed",
                transfer_id=transfer_id,
                error=str(exc),
                final=final,
            )
            raise

        transfer.provider_transfer_id = provider_transfer_id
        transfer.status = TransferStatus.CREATED
        fee = booking.price_minor - transfer.amount_minor
        reference = provider_transfer_id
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
        session.commit()
        logger.info("transfer.created", transfer_id=transfer_id)


@shared_task(
    bind=True,
    name="app.workers.tasks_payments.refund_booking",
    autoretry_for=(PaymentProviderError, TransientError),
    retry_backoff=True,
    retry_backoff_max=300,
    max_retries=REFUND_MAX_RETRIES,
)
def refund_booking(self, refund_id: str) -> None:  # noqa: ANN001
    with sync_session() as session:
        refund = session.get(Refund, uuid.UUID(refund_id), with_for_update=True)
        if refund is None or refund.status != RefundStatus.PENDING:
            return
        booking = session.get(Booking, refund.booking_id, with_for_update=True)
        payment = session.get(Payment, refund.payment_id)
        if booking is None or payment is None or payment.payment_intent_id is None:
            refund.status = RefundStatus.FAILED
            session.commit()
            logger.error("refund.missing_context", refund_id=refund_id)
            return

        provider = get_payment_provider()

        # 1. Reverse the vendor's transfer before refunding the customer.
        transfer = session.execute(
            select(Transfer).where(Transfer.booking_id == booking.id).with_for_update()
        ).scalar_one_or_none()
        vendor_reversal = 0
        reversed_transfer = False
        if (
            transfer is not None
            and transfer.status == TransferStatus.CREATED
            and booking.price_minor > 0
        ):
            vendor_reversal = min(
                refund.amount_minor * transfer.amount_minor // booking.price_minor,
                transfer.amount_minor,
            )
            if vendor_reversal > 0:
                try:
                    run_coroutine_sync(
                        provider.reverse_transfer(
                            transfer_id=transfer.provider_transfer_id or "",
                            amount_minor=vendor_reversal,
                            idempotency_key=f"transfer-reversal:{refund.id}",
                        )
                    )
                except Exception as exc:
                    session.rollback()
                    logger.warning("refund.reversal_failed", refund_id=refund_id, error=str(exc))
                    raise
                reversed_transfer = True
                write_entry_sync(
                    session,
                    booking_id=booking.id,
                    vendor_id=transfer.vendor_id,
                    entry_type=LedgerEntryType.TRANSFER_REVERSAL,
                    amount_minor=vendor_reversal,
                    currency=booking.currency,
                    reference_id=f"reversal:{refund.id}",
                )
                if vendor_reversal >= transfer.amount_minor:
                    transfer.status = TransferStatus.REVERSED

        # 2. Refund the customer against the original charge.
        try:
            result = run_coroutine_sync(
                provider.refund_payment(
                    payment_intent_id=payment.payment_intent_id,
                    amount_minor=refund.amount_minor,
                    idempotency_key=refund.idempotency_key,
                )
            )
        except Exception as exc:
            session.rollback()
            if self.request.retries >= REFUND_MAX_RETRIES:
                with sync_session() as failed:
                    row = failed.get(Refund, uuid.UUID(refund_id), with_for_update=True)
                    if row is not None and row.status == RefundStatus.PENDING:
                        row.status = RefundStatus.FAILED
                    failed.commit()
                logger.error("refund.failed_permanently", refund_id=refund_id, error=str(exc))
            else:
                logger.warning("refund.provider_failed", refund_id=refund_id, error=str(exc))
            raise

        refund.status = RefundStatus.SUCCEEDED
        refund.provider_refund_id = result.provider_refund_id
        # A platform-fee reversal only makes sense if a vendor transfer was paid.
        fee_reversal = (refund.amount_minor - vendor_reversal) if reversed_transfer else 0
        write_entry_sync(
            session,
            booking_id=booking.id,
            vendor_id=booking.vendor_id,
            entry_type=LedgerEntryType.REFUND,
            amount_minor=-refund.amount_minor,
            currency=booking.currency,
            reference_id=result.provider_refund_id,
        )
        if fee_reversal > 0:
            write_entry_sync(
                session,
                booking_id=booking.id,
                vendor_id=booking.vendor_id,
                entry_type=LedgerEntryType.PLATFORM_FEE_REVERSAL,
                amount_minor=fee_reversal,
                currency=booking.currency,
                reference_id=result.provider_refund_id,
            )

        succeeded_total = session.execute(
            select(Refund.amount_minor).where(
                Refund.payment_id == payment.id,
                Refund.status == RefundStatus.SUCCEEDED,
            )
        ).scalars()
        total = sum(succeeded_total)
        payment.status = (
            PaymentStatus.REFUNDED
            if total >= payment.amount_minor
            else PaymentStatus.PARTIALLY_REFUNDED
        )
        if booking.status in (
            BookingStatus.CANCELLED_BY_CUSTOMER,
            BookingStatus.CANCELLED_BY_VENDOR,
        ):
            booking.status = BookingStatus.REFUNDED
        session.commit()
        logger.info("refund.succeeded", refund_id=refund_id, amount=refund.amount_minor)


@shared_task(name="app.workers.tasks_payments.reconcile_pending_work")
def reconcile_pending_work() -> dict[str, int]:
    """Re-dispatch durable work that a lost task message left behind.

    Task dispatch is best effort (the broker may be down, a worker may die
    mid-task). The database rows are the source of truth, so this sweeper
    finds work that has been pending for too long and dispatches it again.
    Every task it calls is idempotent.
    """
    now = _now()
    stale = now - timedelta(minutes=settings.STALE_WORK_MINUTES)
    stuck = now - timedelta(minutes=settings.STALE_PROCESSING_MINUTES)

    with sync_session() as session:
        # Workers that died mid-event leave rows in PROCESSING. Only reclaim
        # ones untouched for a while, never events being processed right now.
        reclaimed = list(
            session.execute(
                update(WebhookEvent)
                .where(
                    WebhookEvent.status == WebhookStatus.PROCESSING,
                    WebhookEvent.updated_at < stuck,
                )
                .values(status=WebhookStatus.RECEIVED)
                .returning(WebhookEvent.provider_event_id)
            ).scalars()
        )
        events = list(
            session.execute(
                select(WebhookEvent.provider_event_id).where(
                    WebhookEvent.status.in_((WebhookStatus.RECEIVED, WebhookStatus.FAILED)),
                    WebhookEvent.updated_at < stale,
                    WebhookEvent.attempts < MAX_ATTEMPTS,
                )
            ).scalars()
        )
        refunds = list(
            session.execute(
                select(Refund.id).where(
                    Refund.status == RefundStatus.PENDING,
                    Refund.updated_at < stale,
                )
            ).scalars()
        )
        transfers = list(
            session.execute(
                select(Transfer.id)
                .join(Booking, Booking.id == Transfer.booking_id)
                .where(
                    Transfer.status == TransferStatus.PENDING,
                    Transfer.updated_at < stale,
                    Booking.status == BookingStatus.COMPLETED,
                )
            ).scalars()
        )
        session.commit()

    from app.workers.enqueue import enqueue

    for provider_event_id in set(events) | set(reclaimed):
        enqueue(process_stripe_event, provider_event_id)
    for refund_id in refunds:
        enqueue(refund_booking, str(refund_id))
    for transfer_id in transfers:
        enqueue(create_transfer_for_booking, str(transfer_id))

    counts = {
        "webhooks": len(set(events) | set(reclaimed)),
        "refunds": len(refunds),
        "transfers": len(transfers),
    }
    if any(counts.values()):
        logger.info("reconcile.redispatched", **counts)
    return counts


# Backwards-compatible name used by older beat schedules.
@shared_task(name="app.workers.tasks_payments.retry_failed_events")
def retry_failed_events() -> int:
    return sum(reconcile_pending_work().values())


@shared_task(name="app.workers.tasks_payments.purge_webhook_payloads")
def purge_webhook_payloads() -> int:
    """Drop raw payloads (which contain customer PII) from old processed events.

    The row itself is kept for de-duplication and audit.
    """
    cutoff = _now() - timedelta(days=settings.WEBHOOK_PAYLOAD_RETENTION_DAYS)
    with sync_session() as session:
        result = session.execute(
            update(WebhookEvent)
            .where(
                WebhookEvent.status == WebhookStatus.PROCESSED,
                WebhookEvent.received_at < cutoff,
                WebhookEvent.payload != {"redacted": True},
            )
            .values(payload={"redacted": True})
            .returning(WebhookEvent.id)
        )
        purged = len(list(result.scalars()))
        session.commit()
    if purged:
        logger.info("webhooks.payloads_purged", count=purged)
    return purged
