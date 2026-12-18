from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_current_user, get_db, require_role
from app.core.rate_limit import limiter
from app.modules.auth.models import User, UserRole
from app.modules.bookings import service
from app.modules.bookings.schemas import (
    BookingCreateRequest,
    BookingDetailOut,
    BookingListResponse,
    BookingOut,
    CancelRequest,
    CheckoutResponse,
    CompleteResponse,
)

router = APIRouter(prefix="/bookings", tags=["bookings"])


@router.post("", response_model=BookingDetailOut, status_code=status.HTTP_201_CREATED)
@limiter.limit("10/minute")
async def create_booking(
    request: Request,
    payload: BookingCreateRequest,
    customer: User = Depends(require_role(UserRole.CUSTOMER)),
    session: AsyncSession = Depends(get_db),
) -> BookingDetailOut:
    booking, checkout = await service.create_pending_booking(
        session, customer=customer, payload=payload
    )
    base = await service._to_out(session, booking)
    return BookingDetailOut(**base.model_dump(), checkout_url=checkout.checkout_url)


@router.get("", response_model=BookingListResponse)
async def list_bookings(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = None,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BookingListResponse:
    return await service.list_bookings(
        session,
        actor=user,
        status_filter=status_filter,
        limit=limit,
        cursor=cursor,
    )


@router.get("/{booking_id}", response_model=BookingOut)
async def get_booking(
    booking_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BookingOut:
    return await service.get_booking_detail(session, booking_id=booking_id, actor=user)


@router.post("/{booking_id}/cancel", response_model=BookingOut)
async def cancel_booking(
    booking_id: uuid.UUID,
    payload: CancelRequest,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> BookingOut:
    return await service.cancel_booking(
        session, booking_id=booking_id, actor=user, reason=payload.reason
    )


@router.post("/{booking_id}/complete", response_model=CompleteResponse)
async def complete_booking(
    booking_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> CompleteResponse:
    return await service.complete_booking(session, booking_id=booking_id, actor=user)


@router.post("/{booking_id}/checkout", response_model=CheckoutResponse)
@limiter.limit("10/minute")
async def create_checkout(
    request: Request,
    booking_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.CUSTOMER)),
    session: AsyncSession = Depends(get_db),
) -> CheckoutResponse:
    return await service.refresh_checkout(session, booking_id=booking_id, customer=user)


@router.post("/{booking_id}/mock-pay", response_model=BookingOut)
async def mock_pay(
    booking_id: uuid.UUID,
    user: User = Depends(require_role(UserRole.CUSTOMER)),
    session: AsyncSession = Depends(get_db),
) -> BookingOut:
    return await service.mock_pay(session, booking_id=booking_id, actor=user)
