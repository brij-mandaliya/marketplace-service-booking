from __future__ import annotations

from datetime import date, datetime, time, timezone

import pytest

from app.modules.availability.slots import (
    AvailabilityWindow,
    BusyInterval,
    generate_slots,
    slot_is_bookable,
)

MONDAY = date(2026, 3, 2)  # Monday
WINDOW = AvailabilityWindow(weekday=0, start_time=time(9, 0), end_time=time(12, 0), timezone="UTC")
RANGE_START = datetime(2026, 3, 2, 0, 0, tzinfo=timezone.utc)
RANGE_END = datetime(2026, 3, 3, 0, 0, tzinfo=timezone.utc)


def test_generates_aligned_slots() -> None:
    slots = generate_slots(
        windows=[WINDOW],
        duration_minutes=60,
        range_start=RANGE_START,
        range_end=RANGE_END,
        step_minutes=60,
        now=datetime(2026, 3, 1, tzinfo=timezone.utc),
    )
    assert [s.hour for s in slots] == [9, 10, 11]


def test_slot_must_fit_inside_window() -> None:
    slots = generate_slots(
        windows=[WINDOW],
        duration_minutes=90,
        range_start=RANGE_START,
        range_end=RANGE_END,
        step_minutes=60,
        now=datetime(2026, 3, 1, tzinfo=timezone.utc),
    )
    assert [s.hour for s in slots] == [9, 10]


def test_busy_interval_removes_overlapping_slots() -> None:
    busy = [
        BusyInterval(
            start=datetime(2026, 3, 2, 10, 15, tzinfo=timezone.utc),
            end=datetime(2026, 3, 2, 11, 15, tzinfo=timezone.utc),
        )
    ]
    slots = generate_slots(
        windows=[WINDOW],
        busy_intervals=busy,
        duration_minutes=60,
        range_start=RANGE_START,
        range_end=RANGE_END,
        step_minutes=60,
        now=datetime(2026, 3, 1, tzinfo=timezone.utc),
    )
    assert [s.hour for s in slots] == [9]


def test_blocked_date_removes_all_slots() -> None:
    slots = generate_slots(
        windows=[WINDOW],
        blocked_dates={MONDAY},
        duration_minutes=60,
        range_start=RANGE_START,
        range_end=RANGE_END,
        step_minutes=60,
        now=datetime(2026, 3, 1, tzinfo=timezone.utc),
    )
    assert slots == []


def test_past_slots_are_removed() -> None:
    slots = generate_slots(
        windows=[WINDOW],
        duration_minutes=60,
        range_start=RANGE_START,
        range_end=RANGE_END,
        step_minutes=60,
        now=datetime(2026, 3, 2, 10, 0, tzinfo=timezone.utc),
    )
    assert [s.hour for s in slots] == [11]


def test_timezone_conversion() -> None:
    window = AvailabilityWindow(
        weekday=0, start_time=time(9, 0), end_time=time(10, 0), timezone="Asia/Kolkata"
    )
    slots = generate_slots(
        windows=[window],
        duration_minutes=60,
        range_start=RANGE_START,
        range_end=RANGE_END,
        step_minutes=60,
        now=datetime(2026, 3, 1, tzinfo=timezone.utc),
    )
    assert len(slots) == 1
    assert slots[0].hour == 3 and slots[0].minute == 30


def test_slot_is_bookable_checks_grid() -> None:
    ok = slot_is_bookable(
        starts_at=datetime(2026, 3, 2, 9, 0, tzinfo=timezone.utc),
        duration_minutes=60,
        windows=[WINDOW],
        now=datetime(2026, 3, 1, tzinfo=timezone.utc),
        step_minutes=60,
    )
    off_grid = slot_is_bookable(
        starts_at=datetime(2026, 3, 2, 9, 15, tzinfo=timezone.utc),
        duration_minutes=60,
        windows=[WINDOW],
        now=datetime(2026, 3, 1, tzinfo=timezone.utc),
        step_minutes=60,
    )
    assert ok is True
    assert off_grid is False


# ---------------------------------------------------------------------------
# Timezone regression: availability is defined on the vendor's local calendar.
# ---------------------------------------------------------------------------
@pytest.mark.parametrize(
    ("tz", "start_hour"),
    [
        ("Asia/Kolkata", 2),  # UTC+5:30: local Monday 02:00 is Sunday in UTC
        ("Pacific/Kiritimati", 1),  # UTC+14
        ("America/Los_Angeles", 20),  # UTC-8: local Monday 20:00 is Tuesday in UTC
        ("Pacific/Pago_Pago", 21),  # UTC-11
    ],
)
def test_every_listed_slot_is_bookable_in_any_timezone(tz: str, start_hour: int) -> None:
    window = AvailabilityWindow(
        weekday=0, start_time=time(start_hour, 0), end_time=time(start_hour + 2, 0), timezone=tz
    )
    slots = generate_slots(
        windows=[window],
        duration_minutes=60,
        range_start=datetime(2027, 1, 1, tzinfo=timezone.utc),
        range_end=datetime(2027, 1, 15, tzinfo=timezone.utc),
    )
    assert len(slots) == 2 * 3  # two Mondays, 3 starts each (30-minute step)
    for slot in slots:
        assert slot_is_bookable(starts_at=slot, duration_minutes=60, windows=[window])


def test_blocked_dates_use_the_vendor_local_date() -> None:
    window = AvailabilityWindow(
        weekday=0, start_time=time(2, 0), end_time=time(4, 0), timezone="Asia/Kolkata"
    )
    local_monday = date(2027, 1, 4)
    slots = generate_slots(
        windows=[window],
        blocked_dates={local_monday},
        duration_minutes=60,
        range_start=datetime(2027, 1, 3, tzinfo=timezone.utc),
        range_end=datetime(2027, 1, 5, tzinfo=timezone.utc),
    )
    assert slots == []


def test_dst_transition_day_produces_valid_utc_slots() -> None:
    # US DST starts 2027-03-14; the 09:00-11:00 local window shifts by an hour in UTC.
    window = AvailabilityWindow(
        weekday=6, start_time=time(9, 0), end_time=time(11, 0), timezone="America/New_York"
    )
    slots = generate_slots(
        windows=[window],
        duration_minutes=60,
        range_start=datetime(2027, 3, 7, tzinfo=timezone.utc),
        range_end=datetime(2027, 3, 15, tzinfo=timezone.utc),
    )
    assert [s.hour for s in slots] == [14, 14, 15, 13, 13, 14]
