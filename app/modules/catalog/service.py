from __future__ import annotations

import base64
import uuid
from datetime import datetime

from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import BadRequestError, ForbiddenError, NotFoundError
from app.modules.auth.models import User, UserRole, UserStatus
from app.modules.catalog.models import Service
from app.modules.catalog.schemas import (
    ServiceCreateRequest,
    ServiceListResponse,
    ServiceOut,
    ServiceUpdateRequest,
)
from app.modules.vendors.models import VendorProfile


def _encode_cursor(created_at: datetime, service_id: uuid.UUID) -> str:
    raw = f"{created_at.isoformat()}|{service_id}"
    return base64.urlsafe_b64encode(raw.encode()).decode()


def _decode_cursor(cursor: str) -> tuple[datetime, uuid.UUID]:
    try:
        raw = base64.urlsafe_b64decode(cursor.encode()).decode()
        ts_str, id_str = raw.split("|", 1)
        return datetime.fromisoformat(ts_str), uuid.UUID(id_str)
    except (ValueError, UnicodeDecodeError) as exc:
        raise BadRequestError("Invalid pagination cursor") from exc


def _vendor_is_bookable():  # noqa: ANN202 - SQL expression
    """Only approved, payout-enabled vendors with an active account are public.

    Applied to every public catalog read and to booking creation, so
    suspending a vendor immediately removes their services from sale.
    """
    return (
        VendorProfile.approved_by_admin.is_(True)
        & VendorProfile.payouts_enabled.is_(True)
        & (User.status == UserStatus.ACTIVE)
    )


def _to_out(service: Service, vendor_name: str | None = None) -> ServiceOut:
    data = ServiceOut.model_validate(service)
    data.vendor_display_name = vendor_name
    return data


async def list_services(
    session: AsyncSession,
    *,
    q: str | None = None,
    category: str | None = None,
    min_price: int | None = None,
    max_price: int | None = None,
    vendor_id: uuid.UUID | None = None,
    limit: int = 20,
    cursor: str | None = None,
) -> ServiceListResponse:
    limit = max(1, min(limit, 100))
    stmt = (
        select(Service, VendorProfile.display_name)
        .join(VendorProfile, VendorProfile.user_id == Service.vendor_id)
        .join(User, User.id == Service.vendor_id)
        .where(Service.is_active.is_(True), _vendor_is_bookable())
    )
    if q:
        needle = f"%{q.strip()}%"
        stmt = stmt.where(or_(Service.title.ilike(needle), Service.description.ilike(needle)))
    if category:
        stmt = stmt.where(Service.category == category)
    if min_price is not None:
        stmt = stmt.where(Service.price_minor >= min_price)
    if max_price is not None:
        stmt = stmt.where(Service.price_minor <= max_price)
    if vendor_id is not None:
        stmt = stmt.where(Service.vendor_id == vendor_id)
    if cursor:
        ts, cid = _decode_cursor(cursor)
        stmt = stmt.where(
            (Service.created_at < ts) | ((Service.created_at == ts) & (Service.id < cid))
        )

    stmt = stmt.order_by(Service.created_at.desc(), Service.id.desc()).limit(limit + 1)
    rows = (await session.execute(stmt)).all()
    has_more = len(rows) > limit
    rows = rows[:limit]
    items = [_to_out(service, name) for service, name in rows]
    next_cursor = None
    if has_more and rows:
        last_service = rows[-1][0]
        next_cursor = _encode_cursor(last_service.created_at, last_service.id)
    return ServiceListResponse(items=items, next_cursor=next_cursor)


async def list_vendor_services(session: AsyncSession, vendor_id: uuid.UUID) -> list[ServiceOut]:
    rows = (
        await session.execute(
            select(Service, VendorProfile.display_name)
            .join(VendorProfile, VendorProfile.user_id == Service.vendor_id)
            .where(Service.vendor_id == vendor_id)
            .order_by(Service.created_at.desc())
        )
    ).all()
    return [_to_out(service, name) for service, name in rows]


async def get_service(
    session: AsyncSession, service_id: uuid.UUID, actor: User | None = None
) -> ServiceOut:
    row = (
        await session.execute(
            select(Service, VendorProfile.display_name, VendorProfile, User)
            .join(VendorProfile, VendorProfile.user_id == Service.vendor_id)
            .join(User, User.id == Service.vendor_id)
            .where(Service.id == service_id)
        )
    ).first()
    if row is None:
        raise NotFoundError("Service not found")
    service, name, vendor, vendor_user = row
    is_owner_or_admin = actor is not None and (
        actor.role == UserRole.ADMIN or actor.id == service.vendor_id
    )
    publicly_visible = (
        service.is_active and vendor.can_publish and vendor_user.status == UserStatus.ACTIVE
    )
    if not publicly_visible and not is_owner_or_admin:
        raise NotFoundError("Service not found")
    return _to_out(service, name)


async def get_active_service(session: AsyncSession, service_id: uuid.UUID) -> Service:
    """Return a service that can be booked right now, or raise 404."""
    service = (
        await session.execute(
            select(Service)
            .join(VendorProfile, VendorProfile.user_id == Service.vendor_id)
            .join(User, User.id == Service.vendor_id)
            .where(Service.id == service_id, Service.is_active.is_(True), _vendor_is_bookable())
        )
    ).scalar_one_or_none()
    if service is None:
        raise NotFoundError("Service not available")
    return service


async def create_service(
    session: AsyncSession, actor: User, payload: ServiceCreateRequest
) -> ServiceOut:
    vendor = await session.get(VendorProfile, actor.id)
    if vendor is None:
        raise NotFoundError("Vendor profile not found")
    if not vendor.can_publish:
        raise ForbiddenError(
            "Vendor must be approved and have payouts enabled before publishing services"
        )
    service = Service(
        vendor_id=actor.id,
        category=payload.category.strip(),
        title=payload.title.strip(),
        description=payload.description,
        duration_minutes=payload.duration_minutes,
        price_minor=payload.price_minor,
        currency=payload.currency.upper(),
        is_active=payload.is_active,
    )
    session.add(service)
    await session.flush()
    await session.commit()
    return _to_out(service, vendor.display_name)


async def update_service(
    session: AsyncSession,
    actor: User,
    service_id: uuid.UUID,
    payload: ServiceUpdateRequest,
) -> ServiceOut:
    service = await session.get(Service, service_id)
    if service is None:
        raise NotFoundError("Service not found")
    if actor.role != UserRole.ADMIN and service.vendor_id != actor.id:
        # 404 avoids leaking the existence of another vendor's service.
        raise NotFoundError("Service not found")

    data = payload.model_dump(exclude_unset=True)
    if data.get("is_active") and actor.role != UserRole.ADMIN:
        vendor_profile = await session.get(VendorProfile, service.vendor_id)
        if vendor_profile is None or not vendor_profile.can_publish:
            raise ForbiddenError(
                "Vendor must be approved and have payouts enabled before publishing services"
            )
    if "currency" in data and data["currency"]:
        data["currency"] = data["currency"].upper()
    for field, value in data.items():
        setattr(service, field, value)
    await session.flush()
    vendor = await session.get(VendorProfile, service.vendor_id)
    await session.commit()
    return _to_out(service, vendor.display_name if vendor else None)


async def deactivate_service(session: AsyncSession, actor: User, service_id: uuid.UUID) -> None:
    service = await session.get(Service, service_id)
    if service is None:
        raise NotFoundError("Service not found")
    if actor.role != UserRole.ADMIN and service.vendor_id != actor.id:
        raise NotFoundError("Service not found")
    service.is_active = False
    await session.flush()
    await session.commit()
