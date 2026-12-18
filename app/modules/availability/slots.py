from __future__ import annotations

from dataclasses import dataclass
from datetime import date, datetime, time, timedelta, timezone
from zoneinfo import ZoneInfo


@dataclass(frozen=True)
class AvailabilityWindow:
    weekday: int  # Monday = 0
    start_time: time
    end_time: time
    timezone: str = "UTC"


@dataclass(frozen=True)
class BusyInterval:
    start: datetime
    end: datetime


def _as_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def _window_bounds_utc(day: date, window: AvailabilityWindow) -> tuple[datetime, datetime]:
    tz = ZoneInfo(window.timezone)
    start = datetime.combine(day, window.start_time, tzinfo=tz)
    end = datetime.combine(day, window.end_time, tzinfo=tz)
    return start.astimezone(timezone.utc), end.astimezone(timezone.utc)


def _overlaps(slot_start: datetime, slot_end: datetime, busy: list[BusyInterval]) -> bool:
    return any(slot_start < interval.end and slot_end > interval.start for interval in busy)


def generate_slots(
    *,
    windows: list[AvailabilityWindow],
    blocked_dates: set[date] | None = None,
    busy_intervals: list[BusyInterval] | None = None,
    duration_minutes: int,
    range_start: datetime,
    range_end: datetime,
    step_minutes: int = 30,
    now: datetime | None = None,
) -> list[datetime]:
    """Generate bookable slot start times.

    Pure function: no database or network access. All returned datetimes are
    timezone-aware UTC values. A slot is omitted when it would run past the
    availability window, overlap an existing booking, occur in the past, or
    fall on a blocked date.
    """
    if duration_minutes <= 0:
        raise ValueError("duration_minutes must be positive")
    if step_minutes <= 0:
        raise ValueError("step_minutes must be positive")

    blocked = blocked_dates or set()
    busy = busy_intervals or []
    now_utc = _as_utc(now) if now is not None else None
    window_start_utc = _as_utc(range_start)
    window_end_utc = _as_utc(range_end)
    duration = timedelta(minutes=duration_minutes)
    step = timedelta(minutes=step_minutes)

    candidates: set[datetime] = set()

    # Availability is defined on the vendor's *local* calendar (weekday and
    # blocked dates). Walk local dates, not UTC dates: for a vendor at UTC+5:30
    # a Monday 02:00 window starts on Sunday in UTC. A one-day margin on each
    # side covers every offset (-12h..+14h); the UTC range filter below then
    # keeps only slots that actually fall inside the requested range.
    first_day = window_start_utc.date() - timedelta(days=1)
    final_day = window_end_utc.date() + timedelta(days=1)

    for window in windows:
        day = first_day
        while day <= final_day:
            if window.weekday == day.weekday() and day not in blocked:
                start_utc, end_utc = _window_bounds_utc(day, window)
                cursor = start_utc
                while cursor + duration <= end_utc:
                    slot_end = cursor + duration
                    in_range = cursor >= window_start_utc and slot_end <= window_end_utc
                    in_future = now_utc is None or cursor > now_utc
                    if in_range and in_future and not _overlaps(cursor, slot_end, busy):
                        candidates.add(cursor)
                    cursor += step
            day += timedelta(days=1)

    return sorted(candidates)


def slot_is_bookable(
    *,
    starts_at: datetime,
    duration_minutes: int,
    windows: list[AvailabilityWindow],
    blocked_dates: set[date] | None = None,
    busy_intervals: list[BusyInterval] | None = None,
    now: datetime | None = None,
    step_minutes: int = 30,
) -> bool:
    """Return True when ``starts_at`` is exactly one of the generated slots."""
    end = starts_at + timedelta(minutes=duration_minutes)
    slots = generate_slots(
        windows=windows,
        blocked_dates=blocked_dates,
        busy_intervals=busy_intervals,
        duration_minutes=duration_minutes,
        range_start=starts_at,
        range_end=end,
        step_minutes=step_minutes,
        now=now,
    )
    normalized = _as_utc(starts_at)
    return normalized in slots
