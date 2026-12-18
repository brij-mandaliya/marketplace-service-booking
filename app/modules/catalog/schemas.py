from __future__ import annotations

import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ServiceCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: str = Field(min_length=2, max_length=60)
    title: str = Field(min_length=3, max_length=160)
    description: str = Field(default="", max_length=8000)
    duration_minutes: int = Field(gt=0, le=1440)
    price_minor: int = Field(ge=100, le=1_000_000_000)
    currency: str = Field(default="INR", min_length=3, max_length=3)
    is_active: bool = True


class ServiceUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: str | None = Field(default=None, min_length=2, max_length=60)
    title: str | None = Field(default=None, min_length=3, max_length=160)
    description: str | None = Field(default=None, max_length=8000)
    duration_minutes: int | None = Field(default=None, gt=0, le=1440)
    price_minor: int | None = Field(default=None, ge=100, le=1_000_000_000)
    currency: str | None = Field(default=None, min_length=3, max_length=3)
    is_active: bool | None = None


class ServiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    vendor_id: uuid.UUID
    vendor_display_name: str | None = None
    category: str
    title: str
    description: str
    duration_minutes: int
    price_minor: int
    currency: str
    is_active: bool
    created_at: datetime


class ServiceListResponse(BaseModel):
    items: list[ServiceOut]
    next_cursor: str | None = None
