from __future__ import annotations

import base64
import uuid
from datetime import datetime, timedelta, timezone

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import (
    BadRequestError,
    ConflictError,
    ForbiddenError,
    NotFoundError,
    PaymentProviderError,
    SlotUnavailableError,
)
from app.modules.audit.service import write_audit
from app.modules.auth.models import User, UserRole
from app.modules.availability.service import is_slot_bookable
from app.modules.bookings.domain import assert_transition
from app.modules.bookings.models import Booking, BookingStatus
from app.modules.bookings.schemas import (
    BookingCreateRequest,
    BookingListResponse,
    BookingOut,
    CheckoutResponse,
    CompleteResponse,
)
from app.modules.catalog.service import get_active_service
from app.modules.ledger.fees import split_for_booking_async
from app.modules.ledger.models import LedgerEntryType
from app.modules.ledger.policy import (
    refund_for_customer_cancellation,
    refund_for_vendor_cancellation,
)
from app.modules.ledger.service import write_entry_async
from app.modules.payments.base import CheckoutResult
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
from app.workers.enqueue import enqueue_after_commit


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _encode_cursor(created_at: datetime, booking_id: uuid.UUID) -> str:
    raw = f"{created_at.isoformat()}|{booking_id}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


def _decode_cursor(cursor: str) -> tuple[datetime, uuid.UUID]:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode()).decode()
        ts_str, id_str = raw.split("|", 1)
        return datetime.fromisoformat(ts_str), uuid.UUID(id_str)
    except (ValueError, UnicodeDecodeError) as exc:
        raise BadRequestError("Invalid pagination cursor") from exc


async def _latest_payment(session: AsyncSession, booking_id: uuid.UUID) -> Payment | None:
    return (
        await session.execute(
            select(Payment)
            .where(Payment.booking_id == booking_id)
            .order_by(Payment.created_at.desc())
            .limit(1)
        )
    ).scalar_one_or_none()


async def _to_out_many(session: AsyncSession, bookings: list[Booking]) -> list[BookingOut]:
    """Serialize bookings with a constant number of queries (no N+1)."""
    if not bookings:
        return []
    from app.modules.catalog.models import Service

    service_ids = {b.service_id for b in bookings}
    vendor_ids = {b.vendor_id for b in bookings}
    booking_ids = [b.id for b in bookings]

    titles = dict(
        (
            await session.execute(
                select(Service.id, Service.title).where(Service.id.in_(service_ids))
            )
        )
        .tuples()
        .all()
    )
    vendor_names = dict(
        (
            await session.execute(
                select(VendorProfile.user_id, VendorProfile.display_name).where(
                    VendorProfile.user_id.in_(vendor_ids)
                )
            )
        )
        .tuples()
        .all()
    )
    # Latest payment per booking in one query (Postgres DISTINCT ON).
    payment_status = dict(
        (
            await session.execute(
                select(Payment.booking_id, Payment.status)
                .where(Payment.booking_id.in_(booking_ids))
                .distinct(Payment.booking_id)
                .order_by(Payment.booking_id, Payment.created_at.desc())
            )
        )
        .tuples()
        .all()
    )
    return [
        BookingOut(
            id=b.id,
            customer_id=b.customer_id,
            vendor_id=b.vendor_id,
            service_id=b.service_id,
            service_title=titles.get(b.service_id),
            vendor_display_name=vendor_names.get(b.vendor_id),
            starts_at=b.starts_at,
            ends_at=b.ends_at,
            status=b.status.value,
            expires_at=b.expires_at,
            price_minor=b.price_minor,
            currency=b.currency,
            payment_status=(payment_status[b.id].value if b.id in payment_status else None),
            created_at=b.created_at,
        )
        for b in bookings
    ]


async def _to_out(session: AsyncSession, booking: Booking) -> BookingOut:
    return (await _to_out_many(session, [booking]))[0]


async def get_booking_for_actor(
    session: AsyncSession,
    booking_id: uuid.UUID,
    actor: User,
    *,
    lock: bool = False,
) -> Booking:
    """Load a booking the actor may see. ``lock=True`` takes a row lock.

    Every state-changing path must lock: cancel, complete, pay and the
    webhook/worker paths all serialize on the booking row, so a refund and a
    vendor transfer can never both be created for one booking.
    """
    booking = await session.get(Booking, booking_id, with_for_update=True if lock else None)
    if booking is None:
        raise NotFoundError("Booking not found")
    if actor.role == UserRole.ADMIN:
        return booking
    if actor.role == UserRole.CUSTOMER and booking.customer_id == actor.id:
        return booking
    if actor.role == UserRole.VENDOR and booking.vendor_id == actor.id:
        return booking
    # Do not leak existence of other users' bookings.
    raise NotFoundError("Booking not found")


def _new_payment(booking: Booking, *, provider_name: str, attempt: int) -> Payment:
    return Payment(
        booking_id=booking.id,
        provider=provider_name,
        amount_minor=booking.price_minor,
        currency=booking.currency,
        status=PaymentStatus.CREATED,
        idempotency_key=f"checkout:booking:{booking.id}:v{attempt}",
    )


async def _open_checkout(
    session: AsyncSession,
    *,
    booking_id: uuid.UUID,
    payment_id: uuid.UUID,
    customer: User,
) -> CheckoutResult:
    """Create the provider checkout session *after* the hold is committed.

    The network call happens outside any row lock. If the provider fails,
    the hold is released immediately so the slot is not blocked for the
    whole hold window.
    """
    provider = get_payment_provider()
    booking = await session.get(Booking, booking_id)
    payment = await session.get(Payment, payment_id)
    if booking is None or payment is None:
        raise NotFoundError("Booking not found")
    try:
        result = await provider.create_checkout(
            booking_id=str(booking.id),
            amount_minor=booking.price_minor,
            currency=booking.currency,
            customer_email=customer.email,
            idempotency_key=payment.idempotency_key,
        )
    except PaymentProviderError:
        booking = await session.get(Booking, booking_id, with_for_update=True)
        payment = await session.get(Payment, payment_id, with_for_update=True)
        if payment is not None and payment.status == PaymentStatus.CREATED:
            payment.status = PaymentStatus.FAILED
            payment.failure_reason = "Could not create checkout session"
        if booking is not None and booking.status == BookingStatus.PENDING_PAYMENT:
            # Only release the hold if no other checkout for it is still open.
            open_payments = (
                await session.execute(
                    select(func.count())
                    .select_from(Payment)
                    .where(
                        Payment.booking_id == booking_id,
                        Payment.status == PaymentStatus.CREATED,
                    )
                )
            ).scalar_one()
            if open_payments == 0:
                booking.status = BookingStatus.EXPIRED
                booking.expires_at = None
        await session.commit()
        raise
    payment.checkout_session_id = result.provider_session_id
    await session.commit()
    return result


async def create_pending_booking(
    session: AsyncSession,
    *,
    customer: User,
    payload: BookingCreateRequest,
) -> tuple[Booking, CheckoutResult]:
    service = await get_active_service(session, payload.service_id)

    # Bound how much inventory one customer can hold without paying.
    pending = (
        await session.execute(
            select(func.count())
            .select_from(Booking)
            .where(
                Booking.customer_id == customer.id,
                Booking.status == BookingStatus.PENDING_PAYMENT,
                Booking.expires_at > _now(),
            )
        )
    ).scalar_one()
    if pending >= settings.MAX_PENDING_BOOKINGS_PER_CUSTOMER:
        raise ConflictError(
            "You have too many unpaid bookings. Complete or cancel one before booking again."
        )

    # Serialize booking attempts for this vendor. The exclusion constraint is
    # the final backstop if anything slips past this lock.
    await session.execute(
        select(VendorProfile).where(VendorProfile.user_id == service.vendor_id).with_for_update()
    )

    starts_at = payload.starts_at.astimezone(timezone.utc)
    ends_at = starts_at + timedelta(minutes=service.duration_minutes)

    if ends_at <= _now():
        raise BadRequestError("Cannot book a slot in the past")

    bookable = await is_slot_bookable(
        session,
        vendor_id=service.vendor_id,
        service=service,
        starts_at=starts_at,
        ends_at=ends_at,
    )
    if not bookable:
        raise SlotUnavailableError("That slot is outside availability or already booked")

    booking = Booking(
        customer_id=customer.id,
        vendor_id=service.vendor_id,
        service_id=service.id,
        starts_at=starts_at,
        ends_at=ends_at,
        status=BookingStatus.PENDING_PAYMENT,
        expires_at=_now() + timedelta(minutes=settings.BOOKING_HOLD_MINUTES),
        price_minor=service.price_minor,
        currency=service.currency,
    )
    session.add(booking)
    try:
        await session.flush()
    except IntegrityError as exc:
        text = str(exc.orig) if exc.orig else str(exc)
        if "no_overlapping_bookings" in text:
            raise SlotUnavailableError(
                "That slot is no longer available. Please choose another."
            ) from exc
        raise ConflictError("Could not create booking") from exc

    payment = _new_payment(booking, provider_name=get_payment_provider().name, attempt=1)
    session.add(payment)
    write_audit(
        session,
        actor_id=customer.id,
        action="booking.created",
        entity="booking",
        entity_id=str(booking.id),
        details={
            "service_id": str(service.id),
            "starts_at": starts_at.isoformat(),
            "price_minor": booking.price_minor,
        },
    )
    await session.flush()
    booking_id, payment_id = booking.id, payment.id
    # Commit the hold now: this releases the vendor lock before we talk to
    # the payment provider.
    await session.commit()

    checkout = await _open_checkout(
        session, booking_id=booking_id, payment_id=payment_id, customer=customer
    )
    return booking, checkout


async def refresh_checkout(
    session: AsyncSession, *, booking_id: uuid.UUID, customer: User
) -> CheckoutResponse:
    booking = await get_booking_for_actor(session, booking_id, customer, lock=True)
    if booking.customer_id != customer.id:
        raise NotFoundError("Booking not found")
    if booking.status != BookingStatus.PENDING_PAYMENT:
        raise ConflictError("This booking is not awaiting payment")
    if booking.expires_at is not None and booking.expires_at <= _now():
        raise ConflictError("The payment hold on this booking has expired")

    provider = get_payment_provider()
    payments = list(
        (await session.execute(select(Payment).where(Payment.booking_id == booking.id))).scalars()
    )
    # Expire every still-open checkout first, so the customer can never pay
    # twice for one booking.
    for previous in payments:
        if previous.status != PaymentStatus.CREATED or not previous.checkout_session_id:
            continue
        still_unpaid = await provider.expire_checkout(
            provider_session_id=previous.checkout_session_id
        )
        if not still_unpaid:
            raise ConflictError(
                "A previous checkout for this booking was already paid. "
                "Your booking will be confirmed shortly."
            )
        previous.status = PaymentStatus.FAILED
        previous.failure_reason = "Superseded by a new checkout session"

    payment = _new_payment(booking, provider_name=provider.name, attempt=len(payments) + 1)
    session.add(payment)
    await session.flush()
    payment_id = payment.id
    await session.commit()

    checkout = await _open_checkout(
        session, booking_id=booking_id, payment_id=payment_id, customer=customer
    )
    return CheckoutResponse(
        booking_id=booking_id,
        checkout_url=checkout.checkout_url,
        provider_session_id=checkout.provider_session_id,
    )


async def list_bookings(
    session: AsyncSession,
    *,
    actor: User,
    status_filter: str | None = None,
    limit: int = 20,
    cursor: str | None = None,
) -> BookingListResponse:
    limit = max(1, min(limit, 100))
    stmt = select(Booking)
    if actor.role == UserRole.CUSTOMER:
        stmt = stmt.where(Booking.customer_id == actor.id)
    elif actor.role == UserRole.VENDOR:
        stmt = stmt.where(Booking.vendor_id == actor.id)
    if status_filter:
        try:
            stmt = stmt.where(Booking.status == BookingStatus(status_filter))
        except ValueError as exc:
            raise BadRequestError("Unknown booking status") from exc
    if cursor:
        ts, cid = _decode_cursor(cursor)
        stmt = stmt.where(
            (Booking.created_at < ts) | ((Booking.created_at == ts) & (Booking.id < cid))
        )
    stmt = stmt.order_by(Booking.created_at.desc(), Booking.id.desc()).limit(limit + 1)
    bookings = list((await session.execute(stmt)).scalars())
    has_more = len(bookings) > limit
    bookings = bookings[:limit]
    items = await _to_out_many(session, bookings)
    next_cursor = None
    if has_more and bookings:
        last = bookings[-1]
        next_cursor = _encode_cursor(last.created_at, last.id)
    return BookingListResponse(items=items, next_cursor=next_cursor)


async def get_booking_detail(
    session: AsyncSession, *, booking_id: uuid.UUID, actor: User
) -> BookingOut:
    booking = await get_booking_for_actor(session, booking_id, actor)
    return await _to_out(session, booking)


async def cancel_booking(
    session: AsyncSession,
    *,
    booking_id: uuid.UUID,
    actor: User,
    reason: str = "",
) -> BookingOut:
    from app.workers.tasks_email import send_booking_email

    booking = await get_booking_for_actor(session, booking_id, actor, lock=True)

    if booking.status == BookingStatus.PENDING_PAYMENT:
        if actor.id != booking.customer_id:
            raise ForbiddenError("Only the customer can cancel an unpaid booking")
        assert_transition(booking.status, BookingStatus.CANCELLED_BY_CUSTOMER)
        booking.status = BookingStatus.CANCELLED_BY_CUSTOMER
        booking.expires_at = None
        # Make any open checkout unusable so a late payment cannot land.
        provider = get_payment_provider()
        open_payments = (
            await session.execute(
                select(Payment).where(
                    Payment.booking_id == booking.id,
                    Payment.status == PaymentStatus.CREATED,
                )
            )
        ).scalars()
        for open_payment in open_payments:
            if open_payment.checkout_session_id:
                try:
                    await provider.expire_checkout(
                        provider_session_id=open_payment.checkout_session_id
                    )
                except PaymentProviderError:
                    # A late payment is still auto-refunded by the webhook.
                    pass
            open_payment.status = PaymentStatus.FAILED
            open_payment.failure_reason = "Booking cancelled before payment"
        write_audit(
            session,
            actor_id=actor.id,
            action="booking.cancelled",
            entity="booking",
            entity_id=str(booking.id),
            details={"reason": reason, "paid": False},
        )
        await session.commit()
        return await _to_out(session, booking)

    if booking.status != BookingStatus.CONFIRMED:
        raise ConflictError(f"Cannot cancel a booking in status {booking.status.value}")

    payment = (
        await session.execute(
            select(Payment)
            .where(
                Payment.booking_id == booking.id,
                Payment.status == PaymentStatus.SUCCEEDED,
            )
            .order_by(Payment.created_at.asc())
            .limit(1)
        )
    ).scalar_one_or_none()

    if actor.id == booking.customer_id:
        target = BookingStatus.CANCELLED_BY_CUSTOMER
        decision = refund_for_customer_cancellation(
            price_minor=booking.price_minor,
            starts_at=booking.starts_at,
            cancelled_at=_now(),
        )
    elif actor.id == booking.vendor_id:
        target = BookingStatus.CANCELLED_BY_VENDOR
        decision = refund_for_vendor_cancellation(price_minor=booking.price_minor)
    else:
        raise ForbiddenError("Not allowed to cancel this booking")

    assert_transition(booking.status, target)
    booking.status = target
    write_audit(
        session,
        actor_id=actor.id,
        action="booking.cancelled",
        entity="booking",
        entity_id=str(booking.id),
        details={"reason": reason, "paid": True, "by": target.value},
    )
    await session.flush()

    if payment is not None and decision.amount_minor > 0:
        existing_count = (
            await session.execute(
                select(func.count()).select_from(Refund).where(Refund.booking_id == booking.id)
            )
        ).scalar_one()
        refund = Refund(
            payment_id=payment.id,
            booking_id=booking.id,
            amount_minor=decision.amount_minor,
            reason=reason or f"{decision.percent}% refund policy",
            status=RefundStatus.PENDING,
            idempotency_key=f"refund:booking:{booking.id}:{existing_count + 1}",
        )
        session.add(refund)
        await session.flush()
        write_audit(
            session,
            actor_id=actor.id,
            action="refund.requested",
            entity="booking",
            entity_id=str(booking.id),
            details={
                "percent": decision.percent,
                "amount_minor": decision.amount_minor,
            },
        )
        from app.workers.tasks_payments import refund_booking

        # Dispatched only once the refund row is committed.
        enqueue_after_commit(session, refund_booking, str(refund.id))

    enqueue_after_commit(
        session, send_booking_email, str(booking.customer_id), "booking_cancelled", str(booking.id)
    )
    await session.commit()
    await session.refresh(booking)
    return await _to_out(session, booking)


async def _create_pending_transfer(session: AsyncSession, booking: Booking) -> Transfer:
    transfer = (
        await session.execute(select(Transfer).where(Transfer.booking_id == booking.id))
    ).scalar_one_or_none()
    if transfer is not None:
        return transfer
    _fee, share = await split_for_booking_async(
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
    await session.flush()
    return transfer


async def complete_booking(
    session: AsyncSession, *, booking_id: uuid.UUID, actor: User
) -> CompleteResponse:
    booking = await get_booking_for_actor(session, booking_id, actor, lock=True)
    if booking.status == BookingStatus.COMPLETED:
        transfer = (
            await session.execute(select(Transfer).where(Transfer.booking_id == booking.id))
        ).scalar_one_or_none()
        if transfer is not None:
            share = transfer.amount_minor
            fee = booking.price_minor - share
        else:
            fee, share = await split_for_booking_async(
                session, vendor_id=booking.vendor_id, price_minor=booking.price_minor
            )
        return CompleteResponse(
            booking_id=booking.id,
            status=booking.status.value,
            platform_fee_minor=fee,
            vendor_share_minor=share,
        )
    if actor.id != booking.vendor_id:
        raise ForbiddenError("Only the vendor can complete this booking")
    if _now() < booking.ends_at:
        # Paying out before the service happened would leave the customer
        # unable to cancel and the platform exposed to non-delivery.
        raise ConflictError(
            "A booking can only be completed after its scheduled end time "
            f"({booking.ends_at.isoformat()})."
        )
    assert_transition(booking.status, BookingStatus.COMPLETED)
    booking.status = BookingStatus.COMPLETED
    await session.flush()

    transfer = await _create_pending_transfer(session, booking)
    share = transfer.amount_minor
    fee = booking.price_minor - share

    write_audit(
        session,
        actor_id=actor.id,
        action="booking.completed",
        entity="booking",
        entity_id=str(booking.id),
        details={"platform_fee_minor": fee, "vendor_share_minor": share},
    )
    from app.workers.tasks_payments import create_transfer_for_booking

    enqueue_after_commit(session, create_transfer_for_booking, str(transfer.id))
    await session.commit()
    return CompleteResponse(
        booking_id=booking.id,
        status=booking.status.value,
        platform_fee_minor=fee,
        vendor_share_minor=share,
    )


async def mock_pay(session: AsyncSession, *, booking_id: uuid.UUID, actor: User) -> BookingOut:
    """Simulate a successful Stripe webhook in mock payment mode (development only)."""
    if not settings.mock_payments_enabled:
        raise NotFoundError("Not found")
    booking = await get_booking_for_actor(session, booking_id, actor, lock=True)
    if booking.customer_id != actor.id:
        raise NotFoundError("Booking not found")
    if booking.status != BookingStatus.PENDING_PAYMENT:
        return await _to_out(session, booking)
    if booking.expires_at is not None and booking.expires_at <= _now():
        raise ConflictError("The payment hold on this booking has expired")

    payment = await _latest_payment(session, booking.id)
    if payment is None:
        raise NotFoundError("Payment not found")

    booking.status = BookingStatus.CONFIRMED
    booking.expires_at = None
    payment.status = PaymentStatus.SUCCEEDED
    payment.payment_intent_id = f"pi_mock_{uuid.uuid4().hex[:24]}"
    await session.flush()

    await write_entry_async(
        session,
        booking_id=booking.id,
        vendor_id=booking.vendor_id,
        entry_type=LedgerEntryType.CHARGE,
        amount_minor=booking.price_minor,
        currency=booking.currency,
        reference_id=payment.payment_intent_id,
    )
    write_audit(
        session,
        actor_id=actor.id,
        action="payment.mock_succeeded",
        entity="booking",
        entity_id=str(booking.id),
        details={"payment_intent_id": payment.payment_intent_id},
    )
    from app.workers.tasks_email import send_booking_email

    enqueue_after_commit(
        session, send_booking_email, str(booking.customer_id), "booking_confirmed", str(booking.id)
    )
    await session.commit()
    return await _to_out(session, booking)
