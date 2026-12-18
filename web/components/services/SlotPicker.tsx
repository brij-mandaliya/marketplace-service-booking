"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import { Alert, Button, cn } from "@/components/ui";
import { errorMessage } from "@/lib/api";
import {
  dayKey,
  dayLabel,
  formatClock,
  groupByDay,
  hourOfDay,
} from "@/lib/format";
import { SLOT_WINDOW_DAYS } from "@/lib/queries/services";
import type { Slot } from "@/lib/types";

const DAY_MS = 24 * 60 * 60 * 1000;

const PARTS = [
  { label: "Morning", from: 0, to: 12 },
  { label: "Afternoon", from: 12, to: 17 },
  { label: "Evening", from: 17, to: 24 },
];

interface SlotPickerProps {
  slots: readonly Slot[] | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  selected: string | null;
  onSelect: (start: string) => void;
  timeZone: string | undefined;
}

/** Pick a day from the booking window, then a start time within it. */
export function SlotPicker({
  slots,
  loading,
  error,
  onRetry,
  selected,
  onSelect,
  timeZone,
}: SlotPickerProps) {
  const [chosenDay, setChosenDay] = useState<string | null>(null);
  const stripRef = useRef<HTMLDivElement>(null);

  const byDay = useMemo(
    () => new Map(groupByDay(slots ?? [], timeZone)),
    [slots, timeZone],
  );

  // Every calendar day in the window, so gaps read as "closed", not missing.
  const days = useMemo(() => {
    if (!slots) return [];
    const now = Date.now();
    const keys = new Set(byDay.keys());
    for (let i = 0; i <= SLOT_WINDOW_DAYS; i += 1) {
      keys.add(dayKey(new Date(now + i * DAY_MS), timeZone));
    }
    return Array.from(keys).sort();
  }, [slots, byDay, timeZone]);

  const selectedDay = selected ? dayKey(selected, timeZone) : null;
  const firstOpen = days.find((key) => byDay.has(key)) ?? null;
  const day =
    [chosenDay, selectedDay].find((key) => key && byDay.has(key)) ?? firstOpen;

  useEffect(() => {
    const strip = stripRef.current;
    const active = strip?.querySelector<HTMLElement>('[aria-pressed="true"]');
    if (!strip || !active) return;
    // Scroll the strip only; scrollIntoView would also move the page.
    strip.scrollLeft =
      active.offsetLeft - strip.clientWidth / 2 + active.clientWidth / 2;
  }, [day]);

  if (loading) {
    return (
      <div role="status">
        <span className="sr-only">Loading availability…</span>
        <div aria-hidden="true">
          <div className="flex gap-2 overflow-hidden">
            {Array.from({ length: 6 }, (_, index) => (
              <div key={index} className="skeleton h-[72px] w-14 shrink-0 rounded-control" />
            ))}
          </div>
          <div className="mt-6 grid grid-cols-3 gap-2">
            {Array.from({ length: 9 }, (_, index) => (
              <div key={index} className="skeleton h-11 rounded-control" />
            ))}
          </div>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <Alert
        tone="error"
        action={
          <Button size="sm" variant="outline" onClick={onRetry}>
            Retry
          </Button>
        }
      >
        Could not load slots. {errorMessage(error, "")}
      </Alert>
    );
  }

  if (!day) {
    return (
      <p className="rounded-xl bg-ink-50 px-4 py-10 text-center text-sm text-ink-600">
        No open slots in the next {SLOT_WINDOW_DAYS} days.
      </p>
    );
  }

  const daySlots = byDay.get(day) ?? [];

  return (
    <div>
      <div
        ref={stripRef}
        role="group"
        aria-label="Choose a day"
        className="scroll-row relative -mx-5 gap-2 px-5 py-1 sm:-mx-6 sm:px-6"
      >
        {days.map((key) => {
          const count = byDay.get(key)?.length ?? 0;
          const active = key === day;
          const { weekday, date } = dayParts(key);
          return (
            <button
              key={key}
              type="button"
              aria-pressed={active}
              aria-label={`${dayLabel(key)}, ${count === 0 ? "no openings" : `${count} openings`}`}
              disabled={count === 0}
              onClick={() => setChosenDay(key)}
              className={cn(
                "flex h-[72px] w-14 shrink-0 flex-col items-center justify-center rounded-control border transition-colors",
                active
                  ? "border-brand-800 bg-brand-800 text-white"
                  : "border-ink-200 bg-white text-ink-900 hover:border-brand-300 hover:bg-brand-50",
                "disabled:border-transparent disabled:bg-ink-50 disabled:text-ink-400",
              )}
            >
              <span className={cn("text-xs", active ? "text-brand-100" : count > 0 && "text-ink-600")}>
                {weekday}
              </span>
              <span className="text-title font-bold tabular-nums">{date}</span>
              <span
                aria-hidden="true"
                className={cn(
                  "mt-0.5 h-1 w-5 rounded-full",
                  count > 0 ? "bg-saffron-400" : "bg-transparent",
                )}
              />
            </button>
          );
        })}
      </div>

      <div
        key={day}
        role="group"
        aria-label={dayLabel(day)}
        className="-mx-1 mt-5 px-1 max-h-[340px] animate-fade-in space-y-5 overflow-y-auto overscroll-contain pb-1 lg:max-h-[min(340px,calc(100dvh-560px))] lg:min-h-[180px]"
      >
        {PARTS.map((part) => {
          const list = daySlots.filter((slot) => {
            const hour = hourOfDay(slot.start, timeZone);
            return hour >= part.from && hour < part.to;
          });
          if (list.length === 0) return null;
          return (
            <div key={part.label}>
              <p className="mb-2 text-sm font-medium text-ink-600">
                {part.label}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {list.map((slot) => (
                  <button
                    key={slot.start}
                    type="button"
                    aria-pressed={selected === slot.start}
                    onClick={() => onSelect(slot.start)}
                    className={cn(
                      "h-11 rounded-control border text-sm font-semibold tabular-nums transition-colors",
                      selected === slot.start
                        ? "border-saffron-500 bg-saffron-400 text-ink-950"
                        : "border-ink-200 bg-white text-ink-800 hover:border-saffron-500 hover:bg-saffron-50",
                    )}
                  >
                    {formatClock(slot.start, timeZone)}
                  </button>
                ))}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function dayParts(key: string): { weekday: string; date: number } {
  const date = new Date(`${key}T12:00:00Z`);
  return {
    weekday: new Intl.DateTimeFormat("en-GB", {
      weekday: "short",
      timeZone: "UTC",
    }).format(date),
    date: date.getUTCDate(),
  };
}
