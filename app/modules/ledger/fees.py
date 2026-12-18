"""Commission resolution shared by the API and background workers."""

from __future__ import annotations

import uuid

from app.core.config import settings
from app.modules.admin.models import PlatformSetting
from app.modules.ledger.commission import split_amount
from app.modules.vendors.models import VendorProfile


def _resolve(vendor: VendorProfile | None, platform: PlatformSetting | None) -> int:
    if vendor is not None and vendor.commission_bps is not None:
        return vendor.commission_bps
    if platform is not None:
        return platform.default_commission_bps
    return settings.DEFAULT_COMMISSION_BPS


async def commission_bps_async(session, vendor_id: uuid.UUID) -> int:  # noqa: ANN001
    vendor = await session.get(VendorProfile, vendor_id)
    platform = await session.get(PlatformSetting, 1)
    return _resolve(vendor, platform)


def commission_bps_sync(session, vendor_id: uuid.UUID) -> int:  # noqa: ANN001
    return _resolve(session.get(VendorProfile, vendor_id), session.get(PlatformSetting, 1))


async def split_for_booking_async(
    session,
    *,
    vendor_id: uuid.UUID,
    price_minor: int,  # noqa: ANN001
) -> tuple[int, int]:
    """Return ``(platform_fee_minor, vendor_share_minor)``."""
    return split_amount(price_minor, await commission_bps_async(session, vendor_id))


def split_for_booking_sync(
    session,
    *,
    vendor_id: uuid.UUID,
    price_minor: int,  # noqa: ANN001
) -> tuple[int, int]:
    return split_amount(price_minor, commission_bps_sync(session, vendor_id))
