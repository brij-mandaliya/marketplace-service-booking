from __future__ import annotations

import pytest

from app.modules.ledger.commission import platform_fee, split_amount, vendor_share


@pytest.mark.parametrize(
    "price,bps,expected",
    [
        (10_000, 1_500, (1_500, 8_500)),
        (100, 1_500, (15, 85)),
        (1, 1_500, (0, 1)),  # rounds half-up: 0.15 -> 0
        (1, 5_000, (1, 0)),  # 0.5 rounds up
        (0, 1_500, (0, 0)),
        (12_345, 2_000, (2_469, 9_876)),
        (9_999, 0, (0, 9_999)),
        (9_999, 10_000, (9_999, 0)),
    ],
)
def test_split_amount(price: int, bps: int, expected: tuple[int, int]) -> None:
    assert split_amount(price, bps) == expected


def test_components_match_split() -> None:
    fee, share = split_amount(149_900, 1_800)
    assert platform_fee(149_900, 1_800) == fee
    assert vendor_share(149_900, 1_800) == share
    assert fee + share == 149_900


@pytest.mark.parametrize("bps", [-1, 10_001])
def test_invalid_bps_rejected(bps: int) -> None:
    with pytest.raises(ValueError):
        split_amount(1000, bps)


def test_negative_price_rejected() -> None:
    with pytest.raises(ValueError):
        split_amount(-1, 100)
