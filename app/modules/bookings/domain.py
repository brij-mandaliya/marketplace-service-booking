from __future__ import annotations

from app.core.errors import InvalidTransitionError
from app.modules.bookings.models import BookingStatus

# The single source of truth for legal booking transitions.
TRANSITIONS: dict[BookingStatus, set[BookingStatus]] = {
    BookingStatus.PENDING_PAYMENT: {
        BookingStatus.CONFIRMED,
        BookingStatus.EXPIRED,
        BookingStatus.CANCELLED_BY_CUSTOMER,
    },
    BookingStatus.CONFIRMED: {
        BookingStatus.COMPLETED,
        BookingStatus.CANCELLED_BY_CUSTOMER,
        BookingStatus.CANCELLED_BY_VENDOR,
    },
    BookingStatus.COMPLETED: set(),
    BookingStatus.EXPIRED: set(),
    BookingStatus.CANCELLED_BY_CUSTOMER: {BookingStatus.REFUNDED},
    BookingStatus.CANCELLED_BY_VENDOR: {BookingStatus.REFUNDED},
    BookingStatus.REFUNDED: set(),
}

TERMINAL_STATUSES = {
    BookingStatus.COMPLETED,
    BookingStatus.EXPIRED,
    BookingStatus.REFUNDED,
}

# Statuses that reserve the vendor's calendar slot.
SLOT_BLOCKING_STATUSES = (
    BookingStatus.PENDING_PAYMENT,
    BookingStatus.CONFIRMED,
    BookingStatus.COMPLETED,
)


def can_transition(current: BookingStatus, target: BookingStatus) -> bool:
    return target in TRANSITIONS.get(current, set())


def assert_transition(current: BookingStatus, target: BookingStatus) -> None:
    if not can_transition(current, target):
        raise InvalidTransitionError(
            f"Cannot transition booking from {current.value} to {target.value}"
        )


def is_terminal(status: BookingStatus) -> bool:
    return status in TERMINAL_STATUSES
