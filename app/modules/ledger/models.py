from __future__ import annotations

import enum
import uuid
from datetime import datetime

from sqlalchemy import BigInteger, DateTime, ForeignKey, Index, String, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.types import enum_type


class LedgerEntryType(str, enum.Enum):
    CHARGE = "CHARGE"
    PLATFORM_FEE = "PLATFORM_FEE"
    VENDOR_EARNING = "VENDOR_EARNING"
    TRANSFER = "TRANSFER"
    REFUND = "REFUND"
    TRANSFER_REVERSAL = "TRANSFER_REVERSAL"
    PLATFORM_FEE_REVERSAL = "PLATFORM_FEE_REVERSAL"
    PAYOUT = "PAYOUT"


class LedgerEntry(Base):
    """Append-only double-entry style ledger.

    Sign convention: money owed to the platform is positive, money paid out is
    negative. For a completed booking the CHARGE, TRANSFER and PLATFORM_FEE
    entries sum to zero.
    """

    __tablename__ = "ledger_entries"
    __table_args__ = (
        # Natural key for idempotent writes. NULLS NOT DISTINCT so a missing
        # reference cannot sneak in a duplicate.
        Index(
            "uq_ledger_natural_key",
            "booking_id",
            "entry_type",
            "reference_id",
            unique=True,
            postgresql_nulls_not_distinct=True,
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    booking_id: Mapped[uuid.UUID] = mapped_column(
        Uuid, ForeignKey("bookings.id", ondelete="RESTRICT"), index=True
    )
    vendor_id: Mapped[uuid.UUID | None] = mapped_column(
        Uuid,
        ForeignKey("vendor_profiles.user_id", ondelete="RESTRICT"),
        nullable=True,
        index=True,
    )
    entry_type: Mapped[LedgerEntryType] = mapped_column(
        enum_type(LedgerEntryType, "ledger_entry_type"), index=True
    )
    amount_minor: Mapped[int] = mapped_column(BigInteger)
    currency: Mapped[str] = mapped_column(String(3))
    reference_id: Mapped[str | None] = mapped_column(String(255), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
