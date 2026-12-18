"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import { Icon } from "@/components/icons";
import { cn } from "@/components/ui";
import {
  currentTimeZone,
  dayKey,
  dayLabel,
  formatClock,
  formatMoney,
  hourOfDay,
  timeZoneAbbreviation,
} from "@/lib/format";
import { useSlotsFor } from "@/lib/queries/services";
import type { Service, Slot } from "@/lib/types";

const ROWS = 4;
const DAYS = 3;

/**
 * Real openings for the first few services, drawn as hours of one day.
 * Filled cells are hours in which an appointment can start.
 */
export function DayBoard({ services }: { services: readonly Service[] }) {
  const shown = useMemo(() => services.slice(0, ROWS), [services]);
  const results = useSlotsFor(shown);
  const [timeZone, setTimeZone] = useState<string | undefined>(undefined);
  const [chosenDay, setChosenDay] = useState<string | null>(null);

  useEffect(() => {
    setTimeZone(currentTimeZone());
  }, []);

  const loading = !timeZone || results.some((result) => result.isLoading);

  const openings = shown.map((service, index) => {
    const byDay = new Map<string, Slot[]>();
    if (!timeZone) return { service, byDay };
    for (const slot of results[index]?.data?.slots ?? []) {
      const key = dayKey(slot.start, timeZone);
      const list = byDay.get(key);
      if (list) list.push(slot);
      else byDay.set(key, [slot]);
    }
    return { service, byDay };
  });

  const days = Array.from(
    new Set(openings.flatMap(({ byDay }) => Array.from(byDay.keys()))),
  )
    .sort()
    .slice(0, DAYS);
  // Open on the first day that most services can still take.
  const busiest = days.reduce<string | undefined>((best, key) => {
    const count = (candidate: string | undefined) =>
      candidate
        ? openings.filter(({ byDay }) => byDay.has(candidate)).length
        : 0;
    return count(key) > count(best) ? key : best;
  }, undefined);
  const day = chosenDay && days.includes(chosenDay) ? chosenDay : busiest;

  const hoursInView = openings.flatMap(({ byDay }) =>
    days.flatMap((key) =>
      (byDay.get(key) ?? []).map((slot) => hourOfDay(slot.start, timeZone)),
    ),
  );
  const firstHour = hoursInView.length ? Math.min(...hoursInView) : 9;
  const lastHour = hoursInView.length ? Math.max(...hoursInView) : 17;
  const hours = Array.from(
    { length: lastHour - firstHour + 1 },
    (_, index) => firstHour + index,
  );

  if (shown.length === 0 || (!loading && days.length === 0)) {
    return (
      <div className="rounded-panel bg-brand-800 p-8 text-brand-100">
        <p className="text-title font-bold text-white">No open times right now</p>
        <p className="mt-2 text-sm">
          Vendors add hours every week. Browse the services below and check back
          soon.
        </p>
      </div>
    );
  }

  return (
    <section
      aria-labelledby="day-board-title"
      className="rounded-panel bg-brand-800 p-4 text-white sm:p-6"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="day-board-title" className="text-title font-bold">
          Open times
        </h2>
        {timeZone ? (
          <p className="text-xs text-brand-200">
            Times in {timeZoneAbbreviation(timeZone)}
          </p>
        ) : null}
      </div>

      <div
        role="group"
        aria-label="Choose a day"
        className="mt-4 grid grid-cols-3 gap-1 rounded-control bg-brand-900 p-1"
      >
        {loading
          ? Array.from({ length: DAYS }, (_, index) => (
              <span key={index} className="h-10 rounded-lg bg-brand-800/60" />
            ))
          : days.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={key === day}
                aria-label={dayLabel(key)}
                onClick={() => setChosenDay(key)}
                className={cn(
                  "h-11 rounded-lg px-1 text-sm font-semibold transition-colors focus-visible:outline-white sm:h-10",
                  key === day
                    ? "bg-white text-brand-900"
                    : "text-brand-200 hover:bg-brand-800 hover:text-white",
                )}
              >
                {shortDay(key)}
              </button>
            ))}
      </div>

      <ul className="mt-3 divide-y divide-brand-700">
        {openings.map(({ service, byDay }) => {
          const slots = (day && byDay.get(day)) || [];
          const open = new Set(
            slots.map((slot) => hourOfDay(slot.start, timeZone)),
          );
          const first = slots[0];
          return (
            <li key={service.id}>
              <Link
                href={
                  first
                    ? `/services/${service.id}?slot=${encodeURIComponent(first.start)}`
                    : `/services/${service.id}`
                }
                className="group -mx-2 block rounded-lg px-2 py-3.5 transition-colors hover:bg-brand-700/60 focus-visible:outline-white"
              >
                <span className="flex items-baseline justify-between gap-4">
                  <span className="min-w-0 truncate text-sm font-semibold">
                    {service.title}
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-brand-200">
                    {formatMoney(service.price_minor, service.currency)}
                  </span>
                </span>
                <span
                  aria-hidden="true"
                  className="mt-2.5 grid h-7 gap-[3px]"
                  style={{
                    gridTemplateColumns: `repeat(${hours.length}, minmax(0, 1fr))`,
                  }}
                >
                  {hours.map((hour, index) => (
                    <span
                      key={`${day}-${hour}`}
                      className={cn(
                        "origin-bottom rounded-[3px]",
                        !loading && open.has(hour)
                          ? "animate-cell-in bg-saffron-400"
                          : "bg-brand-900",
                      )}
                      style={{ animationDelay: `${index * 18}ms` }}
                    />
                  ))}
                </span>
                <span className="mt-2 flex items-center justify-between text-xs text-brand-200">
                  {loading ? (
                    "Checking times…"
                  ) : first ? (
                    <span>
                      First opening{" "}
                      <span className="font-semibold text-saffron-300">
                        {formatClock(first.start, timeZone)}
                      </span>
                    </span>
                  ) : (
                    "No openings this day"
                  )}
                  <Icon
                    name="arrowRight"
                    className="h-4 w-4 transition-transform group-hover:translate-x-1"
                  />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>

      <div
        aria-hidden="true"
        className="mt-1 flex justify-between text-xs tabular-nums text-brand-300"
      >
        <span>{hourLabel(firstHour)}</span>
        <span>{hourLabel(Math.round((firstHour + lastHour + 1) / 2))}</span>
        <span>{hourLabel(lastHour + 1)}</span>
      </div>
    </section>
  );
}

/** "2026-12-17" → "Thu 17" */
function shortDay(key: string): string {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    timeZone: "UTC",
  })
    .format(new Date(`${key}T12:00:00Z`))
    .replace(",", "");
}

function hourLabel(hour: number): string {
  const normal = hour % 24;
  return `${normal % 12 || 12} ${normal < 12 ? "am" : "pm"}`;
}
