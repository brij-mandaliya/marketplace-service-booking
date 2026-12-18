from __future__ import annotations

import uuid

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.dependencies import get_db, require_role
from app.modules.admin import service
from app.modules.admin.schemas import (
    AuditLogOut,
    CommissionUpdateRequest,
    PaymentAdminOut,
    RefundAdminOut,
    SimpleMessage,
    VendorAdminOut,
    WebhookAdminOut,
)
from app.modules.auth.models import User, UserRole

router = APIRouter(prefix="/admin", tags=["admin"])
admin_only = require_role(UserRole.ADMIN)


@router.get("/vendors", response_model=list[VendorAdminOut])
async def list_vendors(
    approved: bool | None = None,
    q: str | None = None,
    limit: int = Query(default=50, ge=1, le=200),
    offset: int = Query(default=0, ge=0),
    _admin: User = Depends(admin_only),
    session: AsyncSession = Depends(get_db),
) -> list[VendorAdminOut]:
    return await service.list_vendors(session, approved=approved, q=q, limit=limit, offset=offset)


@router.post("/vendors/{vendor_id}/approve", response_model=VendorAdminOut)
async def approve_vendor(
    vendor_id: uuid.UUID,
    admin: User = Depends(admin_only),
    session: AsyncSession = Depends(get_db),
) -> VendorAdminOut:
    return await service.approve_vendor(session, vendor_id=vendor_id, admin=admin)


@router.post("/vendors/{vendor_id}/suspend", response_model=SimpleMessage)
async def suspend_vendor(
    vendor_id: uuid.UUID,
    admin: User = Depends(admin_only),
    session: AsyncSession = Depends(get_db),
) -> SimpleMessage:
    await service.suspend_vendor(session, vendor_id=vendor_id, admin=admin)
    return SimpleMessage(message="Vendor suspended")


@router.get("/commission")
async def get_commission(
    _admin: User = Depends(admin_only),
    session: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    return {"commission_bps": await service.get_global_commission(session)}


@router.put("/commission")
async def set_commission(
    payload: CommissionUpdateRequest,
    admin: User = Depends(admin_only),
    session: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    value = await service.set_global_commission(
        session, commission_bps=payload.commission_bps, admin=admin
    )
    return {"commission_bps": value}


@router.put("/vendors/{vendor_id}/commission", response_model=SimpleMessage)
async def set_vendor_commission(
    vendor_id: uuid.UUID,
    payload: CommissionUpdateRequest,
    admin: User = Depends(admin_only),
    session: AsyncSession = Depends(get_db),
) -> SimpleMessage:
    await service.set_vendor_commission(
        session,
        vendor_id=vendor_id,
        commission_bps=payload.commission_bps,
        admin=admin,
    )
    return SimpleMessage(message="Vendor commission updated")


@router.get("/payments", response_model=list[PaymentAdminOut])
async def list_payments(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    _admin: User = Depends(admin_only),
    session: AsyncSession = Depends(get_db),
) -> list[PaymentAdminOut]:
    return await service.list_payments(session, status=status_filter, limit=limit)


@router.get("/refunds", response_model=list[RefundAdminOut])
async def list_refunds(
    limit: int = Query(default=50, ge=1, le=200),
    _admin: User = Depends(admin_only),
    session: AsyncSession = Depends(get_db),
) -> list[RefundAdminOut]:
    return await service.list_refunds(session, limit=limit)


@router.get("/webhooks", response_model=list[WebhookAdminOut])
async def list_webhooks(
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=50, ge=1, le=200),
    _admin: User = Depends(admin_only),
    session: AsyncSession = Depends(get_db),
) -> list[WebhookAdminOut]:
    return await service.list_webhooks(session, status=status_filter, limit=limit)


@router.post("/webhooks/{event_id}/retry", response_model=SimpleMessage)
async def retry_webhook(
    event_id: uuid.UUID,
    admin: User = Depends(admin_only),
    session: AsyncSession = Depends(get_db),
) -> SimpleMessage:
    await service.retry_webhook(session, event_id=event_id, admin=admin)
    return SimpleMessage(message="Webhook event re-queued")


@router.get("/audit-logs", response_model=list[AuditLogOut])
async def list_audit_logs(
    limit: int = Query(default=100, ge=1, le=500),
    _admin: User = Depends(admin_only),
    session: AsyncSession = Depends(get_db),
) -> list[AuditLogOut]:
    return await service.list_audit_logs(session, limit=limit)
