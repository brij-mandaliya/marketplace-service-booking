from __future__ import annotations

import uuid
from datetime import date, datetime, time

from pydantic import BaseModel, ConfigDict, Field, model_validator


class AvailabilityRuleInput(BaseModel):
    model_config = ConfigDict(extra="forbid")

    weekday: int = Field(ge=0, le=6)
    start_time: time
    end_time: time
    timezone: str = Field(default="UTC", min_length=1, max_length=64)

    @model_validator(mode="after")
    def _check_range(self) -> AvailabilityRuleInput:
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time")
        return self


class AvailabilityReplaceRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rules: list[AvailabilityRuleInput] = Field(default_factory=list)


class AvailabilityRuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    weekday: int
    start_time: time
    end_time: time
    timezone: str


class AvailabilityExceptionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    date: date
    is_blocked: bool = True


class AvailabilityExceptionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    date: date
    is_blocked: bool


class SlotOut(BaseModel):
    start: datetime
    end: datetime


class SlotsResponse(BaseModel):
    vendor_id: uuid.UUID
    service_id: uuid.UUID
    duration_minutes: int
    slots: list[SlotOut]
