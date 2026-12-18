from __future__ import annotations

import pytest

from app.core.errors import InvalidTransitionError
from app.modules.bookings.domain import (
    assert_transition,
    can_transition,
    is_terminal,
)
from app.modules.bookings.models import BookingStatus as S


def test_happy_path_transitions() -> None:
    assert can_transition(S.PENDING_PAYMENT, S.CONFIRMED)
    assert can_transition(S.CONFIRMED, S.COMPLETED)
    assert can_transition(S.CONFIRMED, S.CANCELLED_BY_CUSTOMER)
    assert can_transition(S.CONFIRMED, S.CANCELLED_BY_VENDOR)
    assert can_transition(S.CANCELLED_BY_CUSTOMER, S.REFUNDED)
    assert can_transition(S.PENDING_PAYMENT, S.EXPIRED)


@pytest.mark.parametrize(
    "current,target",
    [
        (S.PENDING_PAYMENT, S.COMPLETED),
        (S.COMPLETED, S.CONFIRMED),
        (S.EXPIRED, S.CONFIRMED),
        (S.REFUNDED, S.COMPLETED),
        (S.CONFIRMED, S.EXPIRED),
    ],
)
def test_invalid_transitions_rejected(current: S, target: S) -> None:
    assert not can_transition(current, target)
    with pytest.raises(InvalidTransitionError):
        assert_transition(current, target)


def test_terminal_statuses() -> None:
    assert is_terminal(S.COMPLETED)
    assert is_terminal(S.EXPIRED)
    assert is_terminal(S.REFUNDED)
    assert not is_terminal(S.CONFIRMED)
