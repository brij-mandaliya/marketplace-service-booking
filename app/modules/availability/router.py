from __future__ import annotations

import uuid
from datetime import date, datetime, timedelta, timezone

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_db, require_role
from app.modules.auth.models import User, UserRole
from app.modules.availability import service
from app.modules.availability.schemas import (
    AvailabilityExceptionOut,
    AvailabilityExceptionRequest,
    AvailabilityReplaceRequest,
    AvailabilityRuleOut,
    SlotsResponse,
)

router = APIRouter(prefix="/vendors", tags=["availability"])


@router.get("/me/availability", response_model=list[AvailabilityRuleOut])
async def get_my_availability(
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> list[AvailabilityRuleOut]:
    return await service.list_rules(session, user.id)


@router.put("/me/availability", response_model=list[AvailabilityRuleOut])
async def replace_my_availability(
    payload: AvailabilityReplaceRequest,
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> list[AvailabilityRuleOut]:
    return await service.replace_rules(session, user.id, payload)


@router.get(
    "/me/availability/exceptions",
    response_model=list[AvailabilityExceptionOut],
)
async def get_my_exceptions(
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> list[AvailabilityExceptionOut]:
    return await service.list_exceptions(session, user.id)


@router.post(
    "/me/availability/exceptions",
    response_model=AvailabilityExceptionOut,
    status_code=status.HTTP_201_CREATED,
)
async def add_my_exception(
    payload: AvailabilityExceptionRequest,
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> AvailabilityExceptionOut:
    return await service.add_exception(
        session, user.id, day=payload.date, is_blocked=payload.is_blocked
    )


@router.delete(
    "/me/availability/exceptions/{day}",
    status_code=status.HTTP_204_NO_CONTENT,
)
async def delete_my_exception(
    day: date,
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> None:
    await service.remove_exception(session, user.id, day)


@router.get("/{vendor_id}/slots", response_model=SlotsResponse)
async def get_slots(
    vendor_id: uuid.UUID,
    service_id: uuid.UUID,
    date_from: datetime | None = Query(default=None, alias="from"),
    date_to: datetime | None = Query(default=None, alias="to"),
    session: AsyncSession = Depends(get_db),
) -> SlotsResponse:
    svc = await service.get_service_for_slots(session, service_id)
    if svc.vendor_id != vendor_id:
        from app.core.errors import NotFoundError

        raise NotFoundError("Service not found for this vendor")
    now = datetime.now(timezone.utc)
    range_start = date_from or now
    range_end = date_to or (range_start + timedelta(days=14))
    return await service.get_bookable_slots(
        session,
        vendor_id=vendor_id,
        service=svc,
        range_start=range_start,
        range_end=range_end,
    )
