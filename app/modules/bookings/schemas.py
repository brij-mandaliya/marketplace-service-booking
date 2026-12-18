from __future__ import annotations

import uuid
from datetime import datetime, timezone

from pydantic import BaseModel, ConfigDict, Field, field_validator


class BookingCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    service_id: uuid.UUID
    starts_at: datetime

    @field_validator("starts_at")
    @classmethod
    def _require_tz(cls, value: datetime) -> datetime:
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)


class BookingOut(BaseModel):
    id: uuid.UUID
    customer_id: uuid.UUID
    vendor_id: uuid.UUID
    service_id: uuid.UUID
    service_title: str | None = None
    vendor_display_name: str | None = None
    starts_at: datetime
    ends_at: datetime
    status: str
    expires_at: datetime | None
    price_minor: int
    currency: str
    payment_status: str | None = None
    created_at: datetime


class BookingDetailOut(BookingOut):
    checkout_url: str | None = None


class BookingListResponse(BaseModel):
    items: list[BookingOut]
    next_cursor: str | None = None


class CancelRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(default="", max_length=1000)


class CheckoutResponse(BaseModel):
    booking_id: uuid.UUID
    checkout_url: str
    provider_session_id: str


class CompleteResponse(BaseModel):
    booking_id: uuid.UUID
    status: str
    platform_fee_minor: int
    vendor_share_minor: int
