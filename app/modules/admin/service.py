from __future__ import annotations

import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import NotFoundError
from app.modules.admin.models import PlatformSetting
from app.modules.admin.schemas import (
    AuditLogOut,
    PaymentAdminOut,
    RefundAdminOut,
    VendorAdminOut,
    WebhookAdminOut,
)
from app.modules.audit.models import AuditLog
from app.modules.audit.service import write_audit
from app.modules.auth.models import User, UserRole, UserStatus
from app.modules.payments.models import Payment, Refund
from app.modules.vendors.models import VendorProfile
from app.modules.webhooks.models import WebhookEvent, WebhookStatus


async def list_vendors(
    session: AsyncSession,
    *,
    approved: bool | None = None,
    q: str | None = None,
    limit: int = 50,
    offset: int = 0,
) -> list[VendorAdminOut]:
    stmt = (
        select(VendorProfile, User)
        .join(User, User.id == VendorProfile.user_id)
        .where(User.role == UserRole.VENDOR)
    )
    if approved is not None:
        stmt = stmt.where(VendorProfile.approved_by_admin.is_(approved))
    if q:
        needle = f"%{q.strip()}%"
        stmt = stmt.where(User.email.ilike(needle) | VendorProfile.display_name.ilike(needle))
    stmt = stmt.order_by(VendorProfile.created_at.desc()).limit(limit).offset(offset)
    rows = (await session.execute(stmt)).all()
    return [
        VendorAdminOut(
            user_id=vendor.user_id,
            email=user.email,
            full_name=user.full_name,
            display_name=vendor.display_name,
            approved_by_admin=vendor.approved_by_admin,
            payouts_enabled=vendor.payouts_enabled,
            onboarding_status=vendor.onboarding_status.value,
            commission_bps=vendor.commission_bps,
            account_status=user.status.value,
            created_at=vendor.created_at,
        )
        for vendor, user in rows
    ]


async def approve_vendor(
    session: AsyncSession, *, vendor_id: uuid.UUID, admin: User
) -> VendorAdminOut:
    vendor = await session.get(VendorProfile, vendor_id)
    user = await session.get(User, vendor_id)
    if vendor is None or user is None:
        raise NotFoundError("Vendor not found")
    vendor.approved_by_admin = True
    if user.status == UserStatus.SUSPENDED:
        user.status = UserStatus.ACTIVE
    await session.flush()
    write_audit(
        session,
        actor_id=admin.id,
        action="vendor.approved",
        entity="vendor",
        entity_id=str(vendor_id),
    )
    await session.commit()
    return VendorAdminOut(
        user_id=vendor.user_id,
        email=user.email,
        full_name=user.full_name,
        display_name=vendor.display_name,
        approved_by_admin=vendor.approved_by_admin,
        payouts_enabled=vendor.payouts_enabled,
        onboarding_status=vendor.onboarding_status.value,
        commission_bps=vendor.commission_bps,
        account_status=user.status.value,
        created_at=vendor.created_at,
    )


async def suspend_vendor(session: AsyncSession, *, vendor_id: uuid.UUID, admin: User) -> None:
    vendor = await session.get(VendorProfile, vendor_id)
    user = await session.get(User, vendor_id)
    if vendor is None or user is None:
        raise NotFoundError("Vendor not found")
    user.status = UserStatus.SUSPENDED
    vendor.approved_by_admin = False
    await session.flush()
    write_audit(
        session,
        actor_id=admin.id,
        action="vendor.suspended",
        entity="vendor",
        entity_id=str(vendor_id),
    )
    await session.commit()


async def set_global_commission(session: AsyncSession, *, commission_bps: int, admin: User) -> int:
    row = await session.get(PlatformSetting, 1)
    if row is None:
        row = PlatformSetting(id=1, default_commission_bps=commission_bps)
        session.add(row)
    else:
        row.default_commission_bps = commission_bps
    await session.flush()
    write_audit(
        session,
        actor_id=admin.id,
        action="commission.global_updated",
        entity="platform",
        entity_id="1",
        details={"commission_bps": commission_bps},
    )
    await session.commit()
    return row.default_commission_bps


async def set_vendor_commission(
    session: AsyncSession,
    *,
    vendor_id: uuid.UUID,
    commission_bps: int | None,
    admin: User,
) -> None:
    vendor = await session.get(VendorProfile, vendor_id)
    if vendor is None:
        raise NotFoundError("Vendor not found")
    vendor.commission_bps = commission_bps
    await session.flush()
    write_audit(
        session,
        actor_id=admin.id,
        action="commission.vendor_updated",
        entity="vendor",
        entity_id=str(vendor_id),
        details={"commission_bps": commission_bps},
    )
    await session.commit()


async def list_payments(
    session: AsyncSession, *, status: str | None = None, limit: int = 50
) -> list[PaymentAdminOut]:
    from app.modules.payments.models import PaymentStatus

    stmt = select(Payment).order_by(Payment.created_at.desc()).limit(limit)
    if status:
        try:
            stmt = stmt.where(Payment.status == PaymentStatus(status))
        except ValueError:
            pass
    rows = (await session.execute(stmt)).scalars()
    return [
        PaymentAdminOut(
            id=p.id,
            booking_id=p.booking_id,
            provider=p.provider,
            amount_minor=p.amount_minor,
            currency=p.currency,
            status=p.status.value,
            failure_reason=p.failure_reason,
            payment_intent_id=p.payment_intent_id,
            created_at=p.created_at,
        )
        for p in rows
    ]


async def list_refunds(session: AsyncSession, *, limit: int = 50) -> list[RefundAdminOut]:
    rows = (
        await session.execute(select(Refund).order_by(Refund.created_at.desc()).limit(limit))
    ).scalars()
    return [
        RefundAdminOut(
            id=r.id,
            booking_id=r.booking_id,
            amount_minor=r.amount_minor,
            reason=r.reason,
            status=r.status.value,
            provider_refund_id=r.provider_refund_id,
            created_at=r.created_at,
        )
        for r in rows
    ]


async def list_webhooks(
    session: AsyncSession, *, status: str | None = None, limit: int = 50
) -> list[WebhookAdminOut]:
    stmt = select(WebhookEvent).order_by(WebhookEvent.received_at.desc()).limit(limit)
    if status:
        try:
            stmt = stmt.where(WebhookEvent.status == WebhookStatus(status))
        except ValueError:
            pass
    rows = (await session.execute(stmt)).scalars()
    return [
        WebhookAdminOut(
            id=w.id,
            provider=w.provider,
            provider_event_id=w.provider_event_id,
            event_type=w.event_type,
            status=w.status.value,
            attempts=w.attempts,
            last_error=w.last_error,
            received_at=w.received_at,
            processed_at=w.processed_at,
        )
        for w in rows
    ]


async def retry_webhook(session: AsyncSession, *, event_id: uuid.UUID, admin: User) -> None:
    event = await session.get(WebhookEvent, event_id)
    if event is None:
        raise NotFoundError("Webhook event not found")
    event.status = WebhookStatus.RECEIVED
    event.last_error = None
    await session.flush()
    write_audit(
        session,
        actor_id=admin.id,
        action="webhook.retried",
        entity="webhook",
        entity_id=str(event_id),
    )
    await session.commit()
    from app.workers.enqueue import enqueue
    from app.workers.tasks_payments import process_stripe_event

    enqueue(process_stripe_event, event.provider_event_id)


async def list_audit_logs(session: AsyncSession, *, limit: int = 100) -> list[AuditLogOut]:
    rows = (
        await session.execute(select(AuditLog).order_by(AuditLog.created_at.desc()).limit(limit))
    ).scalars()
    return [
        AuditLogOut(
            id=log.id,
            actor_id=log.actor_id,
            action=log.action,
            entity=log.entity,
            entity_id=log.entity_id,
            metadata=log.details,
            created_at=log.created_at,
        )
        for log in rows
    ]


async def get_global_commission(session: AsyncSession) -> int:
    row = await session.get(PlatformSetting, 1)
    return row.default_commission_bps if row is not None else settings.DEFAULT_COMMISSION_BPS
