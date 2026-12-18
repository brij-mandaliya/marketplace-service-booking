from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_db, require_role
from app.modules.auth.models import User, UserRole
from app.modules.payments.models import Transfer
from app.modules.vendors import service
from app.modules.vendors.schemas import (
    EarningsSummary,
    OnboardingLinkResponse,
    TransferOut,
    VendorMeOut,
    VendorPublicOut,
    VendorUpdateRequest,
)

router = APIRouter(prefix="/vendors", tags=["vendors"])


@router.get("/me", response_model=VendorMeOut)
async def get_my_profile(
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> VendorMeOut:
    return await service.get_me(session, user)


@router.put("/me", response_model=VendorMeOut)
async def update_my_profile(
    payload: VendorUpdateRequest,
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> VendorMeOut:
    return await service.update_profile(
        session, user, display_name=payload.display_name, bio=payload.bio
    )


@router.post("/me/onboarding-link", response_model=OnboardingLinkResponse)
async def onboarding_link(
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> OnboardingLinkResponse:
    url, account_id = await service.create_onboarding_link(session, user)
    return OnboardingLinkResponse(url=url, account_id=account_id)


@router.post("/me/mock-onboard", response_model=VendorMeOut)
async def mock_onboard(
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> VendorMeOut:
    return await service.mock_complete_onboarding(session, user)


@router.get("/me/earnings", response_model=EarningsSummary)
async def my_earnings(
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> EarningsSummary:
    return await service.earnings_summary(session, user.id)


@router.get("/me/transfers", response_model=list[TransferOut])
async def my_transfers(
    limit: int = Query(default=50, ge=1, le=200),
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> list[TransferOut]:
    rows = (
        await session.execute(
            select(Transfer)
            .where(Transfer.vendor_id == user.id)
            .order_by(Transfer.created_at.desc())
            .limit(limit)
        )
    ).scalars()
    return [TransferOut.model_validate(t) for t in rows]


@router.get("/{vendor_id}", response_model=VendorPublicOut)
async def get_vendor(
    vendor_id: uuid.UUID,
    session: AsyncSession = Depends(get_db),
) -> VendorPublicOut:
    return await service.get_public_vendor(session, vendor_id)
