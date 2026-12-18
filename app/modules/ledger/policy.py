from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta

FULL_REFUND_CUTOFF = timedelta(hours=24)


@dataclass(frozen=True)
class RefundDecision:
    percent: int  # 0, 50, or 100
    amount_minor: int


def refund_for_customer_cancellation(
    *,
    price_minor: int,
    starts_at: datetime,
    cancelled_at: datetime,
) -> RefundDecision:
    """Refund policy for customer-initiated cancellations.

    - More than 24h before start: 100%
    - 0 to 24h before start (inclusive of the boundary): 50%
    - At or after start: 0%
    """
    if price_minor < 0:
        raise ValueError("price_minor must be non-negative")
    if cancelled_at >= starts_at:
        percent = 0
    elif starts_at - cancelled_at > FULL_REFUND_CUTOFF:
        percent = 100
    else:
        percent = 50
    amount = price_minor * percent // 100
    return RefundDecision(percent=percent, amount_minor=amount)


def refund_for_vendor_cancellation(*, price_minor: int) -> RefundDecision:
    return RefundDecision(percent=100, amount_minor=price_minor)


def refund_for_late_payment(*, price_minor: int) -> RefundDecision:
    """Payment captured after hold expiry / cancellation: refund in full."""
    return RefundDecision(percent=100, amount_minor=price_minor)
