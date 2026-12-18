from __future__ import annotations

import uuid

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import settings
from app.core.errors import ForbiddenError, NotFoundError
from app.modules.audit.service import write_audit
from app.modules.auth.models import User, UserRole, UserStatus
from app.modules.catalog.models import Service
from app.modules.payments.service import get_payment_provider
from app.modules.vendors.models import OnboardingStatus, VendorProfile
from app.modules.vendors.schemas import (
    EarningsSummary,
    VendorMeOut,
    VendorPublicOut,
)


def _me_out(vendor: VendorProfile, user: User) -> VendorMeOut:
    return VendorMeOut(
        user_id=vendor.user_id,
        display_name=vendor.display_name,
        bio=vendor.bio,
        stripe_account_id=vendor.stripe_account_id,
        onboarding_status=vendor.onboarding_status.value,
        payouts_enabled=vendor.payouts_enabled,
        approved_by_admin=vendor.approved_by_admin,
        commission_bps=vendor.commission_bps,
        can_publish=vendor.can_publish,
        created_at=vendor.created_at,
    )


async def get_public_vendor(session: AsyncSession, vendor_id: uuid.UUID) -> VendorPublicOut:
    row = (
        await session.execute(
            select(VendorProfile, User)
            .join(User, User.id == VendorProfile.user_id)
            .where(
                VendorProfile.user_id == vendor_id,
                User.role == UserRole.VENDOR,
                User.status == UserStatus.ACTIVE,
            )
        )
    ).first()
    if row is None:
        raise NotFoundError("Vendor not found")
    vendor, user = row
    count = (
        await session.execute(
            select(func.count())
            .select_from(Service)
            .where(Service.vendor_id == vendor.user_id, Service.is_active.is_(True))
        )
    ).scalar_one()
    return VendorPublicOut(
        user_id=vendor.user_id,
        display_name=vendor.display_name,
        bio=vendor.bio,
        member_since=vendor.created_at,
        service_count=count,
    )


async def get_me(session: AsyncSession, user: User) -> VendorMeOut:
    vendor = await session.get(VendorProfile, user.id)
    if vendor is None:
        raise NotFoundError("Vendor profile not found")
    return _me_out(vendor, user)


async def update_profile(
    session: AsyncSession, user: User, *, display_name: str, bio: str | None
) -> VendorMeOut:
    vendor = await session.get(VendorProfile, user.id)
    if vendor is None:
        raise NotFoundError("Vendor profile not found")
    vendor.display_name = display_name.strip()
    vendor.bio = bio
    await session.flush()
    await session.commit()
    return _me_out(vendor, user)


async def create_onboarding_link(session: AsyncSession, user: User) -> tuple[str, str]:
    vendor = await session.get(VendorProfile, user.id)
    if vendor is None:
        raise NotFoundError("Vendor profile not found")
    if not vendor.approved_by_admin:
        raise ForbiddenError("Your vendor account must be approved by an admin first")

    provider = get_payment_provider()
    if vendor.stripe_account_id is None:
        account_id = await provider.create_connect_account(
            email=user.email,
            vendor_id=str(user.id),
            idempotency_key=f"connect-account:{user.id}",
        )
        vendor.stripe_account_id = account_id
        if vendor.onboarding_status == OnboardingStatus.PENDING:
            vendor.onboarding_status = OnboardingStatus.INCOMPLETE
        await session.flush()

    url = await provider.create_account_link(account_id=vendor.stripe_account_id)
    write_audit(
        session,
        actor_id=user.id,
        action="vendor.onboarding_link_created",
        entity="vendor",
        entity_id=str(user.id),
        details={"provider": provider.name},
    )
    await session.commit()
    return url, vendor.stripe_account_id


async def mock_complete_onboarding(session: AsyncSession, user: User) -> VendorMeOut:
    if settings.PAYMENT_PROVIDER != "mock":
        raise ForbiddenError("Mock onboarding is only available in mock payment mode")
    vendor = await session.get(VendorProfile, user.id)
    if vendor is None:
        raise NotFoundError("Vendor profile not found")
    if vendor.stripe_account_id is None:
        vendor.stripe_account_id = f"acct_mock_{uuid.uuid4().hex[:20]}"
    vendor.payouts_enabled = True
    vendor.onboarding_status = OnboardingStatus.ACTIVE
    await session.flush()
    write_audit(
        session,
        actor_id=user.id,
        action="vendor.mock_onboarding_completed",
        entity="vendor",
        entity_id=str(user.id),
    )
    await session.commit()
    return _me_out(vendor, user)


async def earnings_summary(session: AsyncSession, vendor_id: uuid.UUID) -> EarningsSummary:
    """Summarise payouts in the vendor's primary currency.

    Amounts in different currencies are never added together. A vendor
    normally sells in one currency; if several exist, the summary covers the
    one with the most completed volume.
    """
    from app.modules.bookings.models import Booking, BookingStatus
    from app.modules.payments.models import Transfer, TransferStatus

    transfers = (
        await session.execute(
            select(Transfer.amount_minor, Transfer.status, Booking.currency)
            .join(Booking, Booking.id == Transfer.booking_id)
            .where(Transfer.vendor_id == vendor_id)
        )
    ).all()

    volume: dict[str, int] = {}
    for amount, _status, currency in transfers:
        volume[currency] = volume.get(currency, 0) + amount
    if volume:
        currency = max(volume, key=lambda code: volume[code])
    else:
        currency = (
            await session.execute(
                select(Service.currency)
                .where(Service.vendor_id == vendor_id)
                .order_by(Service.created_at)
                .limit(1)
            )
        ).scalar_one_or_none() or "INR"

    in_currency = [(a, st) for a, st, cur in transfers if cur == currency]
    total = sum(a for a, st in in_currency if st != TransferStatus.REVERSED)
    pending = sum(a for a, st in in_currency if st == TransferStatus.PENDING)
    paid = sum(a for a, st in in_currency if st == TransferStatus.CREATED)

    completed = (
        await session.execute(
            select(func.count())
            .select_from(Booking)
            .where(
                Booking.vendor_id == vendor_id,
                Booking.status == BookingStatus.COMPLETED,
            )
        )
    ).scalar_one()

    return EarningsSummary(
        currency=currency,
        total_earned_minor=total,
        pending_minor=pending,
        paid_minor=paid,
        completed_bookings=completed,
    )
