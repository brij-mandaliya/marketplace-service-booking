from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class VendorAdminOut(BaseModel):
    user_id: uuid.UUID
    email: str
    full_name: str
    display_name: str
    approved_by_admin: bool
    payouts_enabled: bool
    onboarding_status: str
    commission_bps: int | None
    account_status: str
    created_at: datetime


class CommissionUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    commission_bps: int = Field(ge=0, le=10_000)


class PaymentAdminOut(BaseModel):
    id: uuid.UUID
    booking_id: uuid.UUID
    provider: str
    amount_minor: int
    currency: str
    status: str
    failure_reason: str | None
    payment_intent_id: str | None
    created_at: datetime


class RefundAdminOut(BaseModel):
    id: uuid.UUID
    booking_id: uuid.UUID
    amount_minor: int
    reason: str
    status: str
    provider_refund_id: str | None
    created_at: datetime


class WebhookAdminOut(BaseModel):
    id: uuid.UUID
    provider: str
    provider_event_id: str
    event_type: str
    status: str
    attempts: int
    last_error: str | None
    received_at: datetime
    processed_at: datetime | None


class AuditLogOut(BaseModel):
    id: int
    actor_id: uuid.UUID | None
    action: str
    entity: str
    entity_id: str
    metadata: dict
    created_at: datetime


class SimpleMessage(BaseModel):
    message: str
