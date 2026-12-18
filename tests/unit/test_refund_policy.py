from __future__ import annotations

from datetime import datetime, timedelta, timezone

import pytest

from app.modules.ledger.policy import (
    refund_for_customer_cancellation,
    refund_for_late_payment,
    refund_for_vendor_cancellation,
)

START = datetime(2026, 3, 2, 10, 0, tzinfo=timezone.utc)


@pytest.mark.parametrize(
    "cancelled_at,expected_percent",
    [
        (START - timedelta(hours=48), 100),
        (START - timedelta(hours=24, seconds=1), 100),
        (START - timedelta(hours=24), 50),  # boundary: not strictly greater
        (START - timedelta(hours=23, minutes=59), 50),
        (START - timedelta(seconds=1), 50),
        (START, 0),
        (START + timedelta(minutes=1), 0),
    ],
)
def test_customer_refund_boundaries(cancelled_at: datetime, expected_percent: int) -> None:
    result = refund_for_customer_cancellation(
        price_minor=10_000, starts_at=START, cancelled_at=cancelled_at
    )
    assert result.percent == expected_percent
    assert result.amount_minor == 10_000 * expected_percent // 100


def test_vendor_cancellation_is_always_full() -> None:
    result = refund_for_vendor_cancellation(price_minor=12_345)
    assert result.percent == 100
    assert result.amount_minor == 12_345


def test_late_payment_is_fully_refunded() -> None:
    result = refund_for_late_payment(price_minor=999)
    assert result.amount_minor == 999
