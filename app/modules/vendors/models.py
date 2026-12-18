from __future__ import annotations

import enum
import uuid
from datetime import datetime

from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, Text, Uuid, func
from sqlalchemy.orm import Mapped, mapped_column

from app.db.base import Base
from app.db.types import enum_type


class OnboardingStatus(str, enum.Enum):
    PENDING = "PENDING"
    INCOMPLETE = "INCOMPLETE"
    ACTIVE = "ACTIVE"
    RESTRICTED = "RESTRICTED"


class VendorProfile(Base):
    __tablename__ = "vendor_profiles"

    user_id: Mapped[uuid.UUID] = mapped_column(
        Uuid,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    display_name: Mapped[str] = mapped_column(String(120))
    bio: Mapped[str | None] = mapped_column(Text, nullable=True)
    stripe_account_id: Mapped[str | None] = mapped_column(String(64), unique=True, nullable=True)
    onboarding_status: Mapped[OnboardingStatus] = mapped_column(
        enum_type(OnboardingStatus, "onboarding_status"),
        default=OnboardingStatus.PENDING,
    )
    payouts_enabled: Mapped[bool] = mapped_column(Boolean, default=False)
    approved_by_admin: Mapped[bool] = mapped_column(Boolean, default=False)
    commission_bps: Mapped[int | None] = mapped_column(Integer, nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )

    @property
    def can_publish(self) -> bool:
        return self.approved_by_admin and self.payouts_enabled
