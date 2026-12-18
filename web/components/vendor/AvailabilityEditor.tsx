"use client";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  Alert,
  Button,
  Card,
  Input,
  Label,
  SectionHeading,
  Select,
  cn,
  fieldA11y,
} from "@/components/ui";
import { errorMessage } from "@/lib/api";
import { currentTimeZone } from "@/lib/format";
import { useAvailability, useSaveAvailability } from "@/lib/queries/vendor";
import { availabilitySchema, toAvailabilityRules } from "@/lib/schemas";
import { listTimeZones, withTimeZone } from "@/lib/timezones";

// Index = API weekday (Python convention: Monday = 0 … Sunday = 6).
export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

interface DayRule {
  enabled: boolean;
  start: string;
  end: string;
}

function defaultDays(): DayRule[] {
  return WEEKDAYS.map((_, weekday) => ({
    enabled: weekday <= 4,
    start: "09:00",
    end: "17:00",
  }));
}

type DayErrors = Record<number, { start?: string; end?: string }>;

export function AvailabilityEditor() {
  const availabilityQuery = useAvailability();
  const save = useSaveAvailability();
  const loaded = useRef(false);
  const [days, setDays] = useState<DayRule[]>(defaultDays);
  const [timezone, setTimezone] = useState("Asia/Kolkata");
  const [dayErrors, setDayErrors] = useState<DayErrors>({});
  const [timezoneError, setTimezoneError] = useState<string | null>(null);
  const [zones, setZones] = useState<string[]>([]);

  // Intl lists differ between server and browser; build after mount.
  useEffect(() => {
    setZones(listTimeZones());
  }, []);

  useEffect(() => {
    if (!availabilityQuery.data || loaded.current) return;
    const rules = availabilityQuery.data;
    if (rules.length > 0) {
      const next = defaultDays().map((day) => ({ ...day, enabled: false }));
      for (const rule of rules) {
        if (rule.weekday < 0 || rule.weekday > 6) continue;
        next[rule.weekday] = {
          enabled: true,
          start: rule.start_time.slice(0, 5),
          end: rule.end_time.slice(0, 5),
        };
      }
      setDays(next);
      setTimezone(rules[0].timezone);
    } else {
      setTimezone(currentTimeZone());
    }
    loaded.current = true;
  }, [availabilityQuery.data]);

  const zoneOptions = useMemo(
    () => withTimeZone(zones, timezone),
    [zones, timezone],
  );

  const updateDay = (index: number, patch: Partial<DayRule>) => {
    setDays((prev) =>
      prev.map((item, itemIndex) =>
        itemIndex === index ? { ...item, ...patch } : item,
      ),
    );
    save.reset();
  };

  const handleSave = () => {
    const parsed = availabilitySchema.safeParse({ days, timezone });
    if (!parsed.success) {
      const nextErrors: DayErrors = {};
      let tzError: string | null = null;
      for (const issue of parsed.error.issues) {
        if (issue.path[0] === "days" && typeof issue.path[1] === "number") {
          const field = issue.path[2] as "start" | "end";
          nextErrors[issue.path[1]] = {
            ...nextErrors[issue.path[1]],
            [field]: issue.message,
          };
        } else if (issue.path[0] === "timezone") {
          tzError = issue.message;
        }
      }
      setDayErrors(nextErrors);
      setTimezoneError(tzError);
      return;
    }
    setDayErrors({});
    setTimezoneError(null);
    save.mutate(toAvailabilityRules(parsed.data));
  };

  const hasErrors = Object.keys(dayErrors).length > 0 || Boolean(timezoneError);

  return (
    <Card>
      <SectionHeading
        title="Weekly availability"
        description="Bookable slots are generated from these recurring hours."
      />

      {availabilityQuery.error ? (
        <Alert tone="error">
          Could not load availability.{" "}
          {errorMessage(availabilityQuery.error, "")}
        </Alert>
      ) : null}

      <fieldset
        className={cn(
          "min-w-0 divide-y divide-ink-100 transition-opacity",
          availabilityQuery.isLoading && "pointer-events-none opacity-40",
        )}
        disabled={availabilityQuery.isLoading}
      >
        <legend className="sr-only">Working hours per weekday</legend>
        {days.map((day, index) => {
          const name = WEEKDAYS[index];
          const errs = dayErrors[index];
          const message = errs?.end ?? errs?.start;
          const errorId = `availability-${index}`;
          return (
            <div key={name} className="py-3.5 first:pt-0">
              <div className="flex flex-wrap items-center gap-x-2">
                <label className="flex min-h-[2.75rem] w-[7rem] cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink-900">
                  <input
                    type="checkbox"
                    checked={day.enabled}
                    onChange={(event) =>
                      updateDay(index, { enabled: event.target.checked })
                    }
                    className="h-[18px] w-[18px] accent-brand-700"
                  />
                  {name}
                </label>
                {day.enabled ? (
                  <div className="flex flex-1 basis-60 items-center gap-2">
                    <Input
                      type="time"
                      aria-label={`${name} start`}
                      aria-invalid={errs?.start ? true : undefined}
                      aria-describedby={message ? `${errorId}-error` : undefined}
                      value={day.start}
                      onChange={(event) =>
                        updateDay(index, { start: event.target.value })
                      }
                      className="min-w-0 flex-1 px-2 tabular-nums max-[359px]:[&::-webkit-calendar-picker-indicator]:hidden"
                    />
                    <span className="text-sm text-ink-500">to</span>
                    <Input
                      type="time"
                      aria-label={`${name} end`}
                      aria-invalid={errs?.end ? true : undefined}
                      aria-describedby={message ? `${errorId}-error` : undefined}
                      value={day.end}
                      onChange={(event) =>
                        updateDay(index, { end: event.target.value })
                      }
                      className="min-w-0 flex-1 px-2 tabular-nums max-[359px]:[&::-webkit-calendar-picker-indicator]:hidden"
                    />
                  </div>
                ) : (
                  <span className="text-sm text-ink-500">Closed</span>
                )}
              </div>
              {day.enabled ? <HoursBar start={day.start} end={day.end} /> : null}
              {message ? (
                <p
                  id={`${errorId}-error`}
                  className="mt-1.5 text-sm font-medium text-red-700"
                >
                  {message}
                </p>
              ) : null}
            </div>
          );
        })}
      </fieldset>

      <div className="mt-4">
        <Label htmlFor="timezone">Timezone</Label>
        <Select
          {...fieldA11y("timezone", timezoneError, "timezone-hint")}
          value={timezone}
          onChange={(event) => {
            setTimezone(event.target.value);
            save.reset();
          }}
        >
          {zoneOptions.length === 0 ? (
            <option value={timezone}>{timezone}</option>
          ) : (
            zoneOptions.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll("_", " ")}
              </option>
            ))
          )}
        </Select>
        {timezoneError ? (
          <p id="timezone-error" className="mt-1.5 text-sm font-medium text-red-700">
            {timezoneError}
          </p>
        ) : null}
      </div>

      {hasErrors ? (
        <div className="mt-3">
          <Alert tone="error">Fix the highlighted hours before saving.</Alert>
        </div>
      ) : null}
      {save.error ? (
        <div className="mt-3">
          <Alert tone="error">
            {errorMessage(save.error, "Could not save availability")}
          </Alert>
        </div>
      ) : null}
      {save.isSuccess ? (
        <div className="mt-3">
          <Alert tone="success">Availability saved.</Alert>
        </div>
      ) : null}

      <p id="timezone-hint" className="mt-2 text-sm text-ink-600">
        Times are local to this timezone. Confirmed and pending bookings
        automatically block overlapping slots.
      </p>
      <Button
        className="mt-5 w-full"
        onClick={handleSave}
        loading={save.isPending}
        disabled={availabilityQuery.isLoading}
      >
        Save availability
      </Button>
    </Card>
  );
}

function dayFraction(time: string): number {
  const [hours, minutes] = time.split(":").map(Number);
  return ((hours || 0) * 60 + (minutes || 0)) / (24 * 60);
}

/** The open window drawn on a midnight-to-midnight track. */
function HoursBar({ start, end }: { start: string; end: string }) {
  const from = dayFraction(start);
  const width = Math.max(0, dayFraction(end) - from);
  return (
    <div
      aria-hidden="true"
      className="relative mt-2 h-2 overflow-hidden rounded-[3px] bg-ink-100"
    >
      <span
        className="absolute inset-y-0 rounded-[3px] bg-saffron-400 transition-[left,width] duration-200"
        style={{ left: `${from * 100}%`, width: `${width * 100}%` }}
      />
    </div>
  );
}
