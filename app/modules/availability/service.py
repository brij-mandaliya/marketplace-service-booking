from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone

from sqlalchemy import delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import BadRequestError, NotFoundError
from app.modules.availability.models import (
    AvailabilityException,
    AvailabilityRule,
)
from app.modules.availability.schemas import (
    AvailabilityExceptionOut,
    AvailabilityReplaceRequest,
    AvailabilityRuleOut,
    SlotOut,
    SlotsResponse,
)
from app.modules.availability.slots import (
    AvailabilityWindow,
    BusyInterval,
    generate_slots,
)
from app.modules.bookings.models import Booking, BookingStatus
from app.modules.catalog.models import Service


async def replace_rules(
    session: AsyncSession,
    vendor_id: uuid.UUID,
    payload: AvailabilityReplaceRequest,
) -> list[AvailabilityRuleOut]:
    await session.execute(delete(AvailabilityRule).where(AvailabilityRule.vendor_id == vendor_id))
    rules: list[AvailabilityRule] = []
    for item in payload.rules:
        rule = AvailabilityRule(
            vendor_id=vendor_id,
            weekday=item.weekday,
            start_time=item.start_time,
            end_time=item.end_time,
            timezone=item.timezone,
        )
        session.add(rule)
        rules.append(rule)
    await session.flush()
    await session.commit()
    return [AvailabilityRuleOut.model_validate(r) for r in rules]


async def list_rules(session: AsyncSession, vendor_id: uuid.UUID) -> list[AvailabilityRuleOut]:
    rows = (
        await session.execute(
            select(AvailabilityRule)
            .where(AvailabilityRule.vendor_id == vendor_id)
            .order_by(AvailabilityRule.weekday, AvailabilityRule.start_time)
        )
    ).scalars()
    return [AvailabilityRuleOut.model_validate(r) for r in rows]


async def add_exception(
    session: AsyncSession,
    vendor_id: uuid.UUID,
    *,
    day: date,
    is_blocked: bool,
) -> AvailabilityExceptionOut:
    existing = (
        await session.execute(
            select(AvailabilityException).where(
                AvailabilityException.vendor_id == vendor_id,
                AvailabilityException.date == day,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        existing.is_blocked = is_blocked
        await session.flush()
        await session.commit()
        return AvailabilityExceptionOut.model_validate(existing)
    exception = AvailabilityException(vendor_id=vendor_id, date=day, is_blocked=is_blocked)
    session.add(exception)
    await session.flush()
    await session.commit()
    return AvailabilityExceptionOut.model_validate(exception)


async def remove_exception(session: AsyncSession, vendor_id: uuid.UUID, day: date) -> None:
    await session.execute(
        delete(AvailabilityException).where(
            AvailabilityException.vendor_id == vendor_id,
            AvailabilityException.date == day,
        )
    )
    await session.commit()


async def list_exceptions(
    session: AsyncSession, vendor_id: uuid.UUID
) -> list[AvailabilityExceptionOut]:
    rows = (
        await session.execute(
            select(AvailabilityException)
            .where(AvailabilityException.vendor_id == vendor_id)
            .order_by(AvailabilityException.date)
        )
    ).scalars()
    return [AvailabilityExceptionOut.model_validate(r) for r in rows]


async def _load_windows(session: AsyncSession, vendor_id: uuid.UUID) -> list[AvailabilityWindow]:
    rows = (
        await session.execute(
            select(AvailabilityRule).where(AvailabilityRule.vendor_id == vendor_id)
        )
    ).scalars()
    return [
        AvailabilityWindow(
            weekday=r.weekday,
            start_time=r.start_time,
            end_time=r.end_time,
            timezone=r.timezone,
        )
        for r in rows
    ]


async def _load_blocked(session: AsyncSession, vendor_id: uuid.UUID) -> set[date]:
    rows = (
        await session.execute(
            select(AvailabilityException.date).where(
                AvailabilityException.vendor_id == vendor_id,
                AvailabilityException.is_blocked.is_(True),
            )
        )
    ).scalars()
    return set(rows)


async def _load_busy(
    session: AsyncSession,
    vendor_id: uuid.UUID,
    range_start: datetime,
    range_end: datetime,
) -> list[BusyInterval]:
    now = datetime.now(timezone.utc)
    rows = (
        await session.execute(
            select(Booking.starts_at, Booking.ends_at).where(
                Booking.vendor_id == vendor_id,
                Booking.status.in_(
                    [
                        BookingStatus.PENDING_PAYMENT,
                        BookingStatus.CONFIRMED,
                        BookingStatus.COMPLETED,
                    ]
                ),
                Booking.starts_at < range_end,
                Booking.ends_at > range_start,
                or_(
                    Booking.status != BookingStatus.PENDING_PAYMENT,
                    Booking.expires_at > now,
                ),
            )
        )
    ).all()
    return [BusyInterval(start=s, end=e) for s, e in rows]


async def get_bookable_slots(
    session: AsyncSession,
    *,
    vendor_id: uuid.UUID,
    service: Service,
    range_start: datetime,
    range_end: datetime,
) -> SlotsResponse:
    if range_end <= range_start:
        raise BadRequestError("'to' must be after 'from'")
    if range_end - range_start > timedelta(days=62):
        raise BadRequestError("Range cannot exceed 62 days")

    windows = await _load_windows(session, vendor_id)
    blocked = await _load_blocked(session, vendor_id)
    busy = await _load_busy(session, vendor_id, range_start, range_end)

    starts = generate_slots(
        windows=windows,
        blocked_dates=blocked,
        busy_intervals=busy,
        duration_minutes=service.duration_minutes,
        range_start=range_start,
        range_end=range_end,
        step_minutes=settings.SLOT_STEP_MINUTES,
        now=datetime.now(timezone.utc),
    )
    duration = timedelta(minutes=service.duration_minutes)
    return SlotsResponse(
        vendor_id=vendor_id,
        service_id=service.id,
        duration_minutes=service.duration_minutes,
        slots=[SlotOut(start=s, end=s + duration) for s in starts],
    )


async def is_slot_bookable(
    session: AsyncSession,
    *,
    vendor_id: uuid.UUID,
    service: Service,
    starts_at: datetime,
    ends_at: datetime,
) -> bool:
    windows = await _load_windows(session, vendor_id)
    if not windows:
        return False
    blocked = await _load_blocked(session, vendor_id)
    busy = await _load_busy(session, vendor_id, starts_at, ends_at)
    starts = generate_slots(
        windows=windows,
        blocked_dates=blocked,
        busy_intervals=busy,
        duration_minutes=service.duration_minutes,
        range_start=starts_at,
        range_end=ends_at,
        step_minutes=settings.SLOT_STEP_MINUTES,
        now=datetime.now(timezone.utc),
    )
    return starts_at.astimezone(timezone.utc) in starts


async def get_service_for_slots(session: AsyncSession, service_id: uuid.UUID) -> Service:
    from app.modules.catalog.service import get_active_service

    try:
        return await get_active_service(session, service_id)
    except NotFoundError as exc:
        raise NotFoundError("Service not found") from exc
