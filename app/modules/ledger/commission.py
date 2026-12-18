from __future__ import annotations


def split_amount(price_minor: int, commission_bps: int) -> tuple[int, int]:
    """Split a price into (platform_fee_minor, vendor_share_minor).

    Rounds the platform fee half-up using integer arithmetic only. Never use
    floats for money.
    """
    if price_minor < 0:
        raise ValueError("price_minor must be non-negative")
    if not (0 <= commission_bps <= 10_000):
        raise ValueError("commission_bps out of range")

    fee = (price_minor * commission_bps + 5_000) // 10_000
    return fee, price_minor - fee


def platform_fee(price_minor: int, commission_bps: int) -> int:
    return split_amount(price_minor, commission_bps)[0]


def vendor_share(price_minor: int, commission_bps: int) -> int:
    return split_amount(price_minor, commission_bps)[1]


def bps_to_percent(bps: int) -> float:
    return bps / 100.0
