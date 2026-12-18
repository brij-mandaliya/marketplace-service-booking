from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class VendorUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    display_name: str = Field(min_length=1, max_length=120)
    bio: str | None = Field(default=None, max_length=4000)


class VendorPublicOut(BaseModel):
    user_id: uuid.UUID
    display_name: str
    bio: str | None
    member_since: datetime
    service_count: int


class VendorMeOut(BaseModel):
    user_id: uuid.UUID
    display_name: str
    bio: str | None
    stripe_account_id: str | None
    onboarding_status: str
    payouts_enabled: bool
    approved_by_admin: bool
    commission_bps: int | None
    can_publish: bool
    created_at: datetime


class OnboardingLinkResponse(BaseModel):
    url: str
    account_id: str


class EarningsSummary(BaseModel):
    currency: str
    total_earned_minor: int
    pending_minor: int
    paid_minor: int
    completed_bookings: int


class TransferOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    booking_id: uuid.UUID
    amount_minor: int
    status: str
    provider_transfer_id: str | None
    created_at: datetime
