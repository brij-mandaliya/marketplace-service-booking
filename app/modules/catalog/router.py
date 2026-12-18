from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_current_user, get_db, get_optional_user, require_role
from app.modules.auth.models import User, UserRole
from app.modules.catalog import service
from app.modules.catalog.schemas import (
    ServiceCreateRequest,
    ServiceListResponse,
    ServiceOut,
    ServiceUpdateRequest,
)

router = APIRouter(prefix="/services", tags=["catalog"])


@router.get("", response_model=ServiceListResponse)
async def list_services(
    q: str | None = None,
    category: str | None = None,
    min_price: int | None = Query(default=None, ge=0),
    max_price: int | None = Query(default=None, ge=0),
    vendor_id: uuid.UUID | None = None,
    limit: int = Query(default=20, ge=1, le=100),
    cursor: str | None = None,
    session: AsyncSession = Depends(get_db),
) -> ServiceListResponse:
    return await service.list_services(
        session,
        q=q,
        category=category,
        min_price=min_price,
        max_price=max_price,
        vendor_id=vendor_id,
        limit=limit,
        cursor=cursor,
    )


@router.get("/mine", response_model=list[ServiceOut])
async def my_services(
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> list[ServiceOut]:
    return await service.list_vendor_services(session, user.id)


@router.get("/{service_id}", response_model=ServiceOut)
async def get_service(
    service_id: uuid.UUID,
    actor: User | None = Depends(get_optional_user),
    session: AsyncSession = Depends(get_db),
) -> ServiceOut:
    return await service.get_service(session, service_id, actor)


@router.post("", response_model=ServiceOut, status_code=status.HTTP_201_CREATED)
async def create_service(
    payload: ServiceCreateRequest,
    user: User = Depends(require_role(UserRole.VENDOR)),
    session: AsyncSession = Depends(get_db),
) -> ServiceOut:
    return await service.create_service(session, user, payload)


@router.patch("/{service_id}", response_model=ServiceOut)
async def update_service(
    service_id: uuid.UUID,
    payload: ServiceUpdateRequest,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> ServiceOut:
    return await service.update_service(session, user, service_id, payload)


@router.delete("/{service_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_service(
    service_id: uuid.UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_db),
) -> None:
    await service.deactivate_service(session, user, service_id)
