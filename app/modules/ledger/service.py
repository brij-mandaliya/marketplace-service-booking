from __future__ import annotations

import uuid

from sqlalchemy import select

from app.modules.ledger.models import LedgerEntry, LedgerEntryType


def _build_entry(
    *,
    booking_id: uuid.UUID,
    vendor_id: uuid.UUID | None,
    entry_type: LedgerEntryType,
    amount_minor: int,
    currency: str,
    reference_id: str | None,
) -> LedgerEntry:
    return LedgerEntry(
        booking_id=booking_id,
        vendor_id=vendor_id,
        entry_type=entry_type,
        amount_minor=amount_minor,
        currency=currency,
        reference_id=reference_id,
    )


async def write_entry_async(
    session,  # noqa: ANN001
    *,
    booking_id: uuid.UUID,
    vendor_id: uuid.UUID | None,
    entry_type: LedgerEntryType,
    amount_minor: int,
    currency: str,
    reference_id: str | None = None,
) -> LedgerEntry | None:
    """Append a ledger entry, idempotently.

    The (booking_id, entry_type, reference_id) tuple is treated as the natural
    key of an entry. Re-running a webhook or task cannot double-count money.
    """
    existing = (
        await session.execute(
            select(LedgerEntry).where(
                LedgerEntry.booking_id == booking_id,
                LedgerEntry.entry_type == entry_type,
                LedgerEntry.reference_id == reference_id,
            )
        )
    ).scalar_one_or_none()
    if existing is not None:
        return None
    entry = _build_entry(
        booking_id=booking_id,
        vendor_id=vendor_id,
        entry_type=entry_type,
        amount_minor=amount_minor,
        currency=currency,
        reference_id=reference_id,
    )
    session.add(entry)
    await session.flush()
    return entry


def write_entry_sync(
    session,  # noqa: ANN001
    *,
    booking_id: uuid.UUID,
    vendor_id: uuid.UUID | None,
    entry_type: LedgerEntryType,
    amount_minor: int,
    currency: str,
    reference_id: str | None = None,
) -> LedgerEntry | None:
    existing = session.execute(
        select(LedgerEntry).where(
            LedgerEntry.booking_id == booking_id,
            LedgerEntry.entry_type == entry_type,
            LedgerEntry.reference_id == reference_id,
        )
    ).scalar_one_or_none()
    if existing is not None:
        return None
    entry = _build_entry(
        booking_id=booking_id,
        vendor_id=vendor_id,
        entry_type=entry_type,
        amount_minor=amount_minor,
        currency=currency,
        reference_id=reference_id,
    )
    session.add(entry)
    session.flush()
    return entry


async def booking_balance_async(session, booking_id: uuid.UUID) -> int:  # noqa: ANN001
    rows = (
        await session.execute(
            select(LedgerEntry.amount_minor).where(LedgerEntry.booking_id == booking_id)
        )
    ).scalars()
    return sum(rows)


def booking_balance_sync(session, booking_id: uuid.UUID) -> int:  # noqa: ANN001
    rows = session.execute(
        select(LedgerEntry.amount_minor).where(LedgerEntry.booking_id == booking_id)
    ).scalars()
    return sum(rows)
