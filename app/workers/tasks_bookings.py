from __future__ import annotations

from datetime import datetime, timedelta, timezone

from celery import shared_task
from sqlalchemy import select, update

from app.core.config import settings
from app.core.logging import get_logger
from app.db.sync_session import sync_session
from app.modules.audit.service import write_audit
from app.modules.bookings.models import Booking, BookingStatus
from app.modules.ledger.fees import split_for_booking_sync
from app.modules.payments.models import Transfer, TransferStatus
from app.workers.enqueue import enqueue_after_commit

logger = get_logger("workers.bookings")


@shared_task(name="app.workers.tasks_bookings.expire_stale_bookings")
def expire_stale_bookings() -> int:
    now = datetime.now(timezone.utc)
    with sync_session() as session:
        result = session.execute(
            update(Booking)
            .where(
                Booking.status == BookingStatus.PENDING_PAYMENT,
                Booking.expires_at.is_not(None),
                Booking.expires_at < now,
            )
            .values(status=BookingStatus.EXPIRED, expires_at=None)
            .returning(Booking.id)
        )
        expired_ids = [row.id for row in result]
        for booking_id in expired_ids:
            write_audit(
                session,
                action="booking.expired",
                entity="booking",
                entity_id=str(booking_id),
            )
        session.commit()
    if expired_ids:
        logger.info("bookings.expired", count=len(expired_ids))
    return len(expired_ids)


def create_pending_transfer_sync(session, booking: Booking) -> Transfer:  # noqa: ANN001
    """Create (or return) the vendor transfer row for a completed booking."""
    transfer = session.execute(
        select(Transfer).where(Transfer.booking_id == booking.id)
    ).scalar_one_or_none()
    if transfer is not None:
        return transfer
    _fee, share = split_for_booking_sync(
        session, vendor_id=booking.vendor_id, price_minor=booking.price_minor
    )
    transfer = Transfer(
        booking_id=booking.id,
        vendor_id=booking.vendor_id,
        amount_minor=share,
        status=TransferStatus.PENDING,
        idempotency_key=f"transfer:booking:{booking.id}",
    )
    session.add(transfer)
    session.flush()
    return transfer


@shared_task(name="app.workers.tasks_bookings.auto_complete_bookings")
def auto_complete_bookings() -> int:
    from app.workers.tasks_payments import create_transfer_for_booking

    cutoff = datetime.now(timezone.utc) - timedelta(hours=settings.AUTO_COMPLETE_GRACE_HOURS)
    completed = 0
    with sync_session() as session:
        booking_ids = list(
            session.execute(
                select(Booking.id).where(
                    Booking.status == BookingStatus.CONFIRMED,
                    Booking.ends_at < cutoff,
                )
            ).scalars()
        )
        session.commit()

    for booking_id in booking_ids:
        # One short transaction per booking: a failure affects only that row.
        with sync_session() as session:
            booking = session.get(Booking, booking_id, with_for_update=True)
            if booking is None or booking.status != BookingStatus.CONFIRMED:
                session.commit()
                continue
            booking.status = BookingStatus.COMPLETED
            transfer = create_pending_transfer_sync(session, booking)
            write_audit(
                session,
                action="booking.auto_completed",
                entity="booking",
                entity_id=str(booking.id),
            )
            enqueue_after_commit(session, create_transfer_for_booking, str(transfer.id))
            session.commit()
            completed += 1

    if completed:
        logger.info("bookings.auto_completed", count=completed)
    return completed
