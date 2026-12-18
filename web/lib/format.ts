// All date helpers take an optional IANA `timeZone`. When omitted, the
// runtime's (browser's) zone is used, which is what customers see.

const LOCALE = "en-IN";

function toDate(value: string | Date): Date {
  return value instanceof Date ? value : new Date(value);
}

function isValid(date: Date): boolean {
  return !Number.isNaN(date.getTime());
}

export function formatMoney(minor: number, currency = "INR"): string {
  try {
    return new Intl.NumberFormat(LOCALE, {
      style: "currency",
      currency,
      maximumFractionDigits: 2,
    }).format(minor / 100);
  } catch {
    return `${(minor / 100).toFixed(2)} ${currency}`;
  }
}

function zoneNameFor(locale: string, date: Date, timeZone?: string): string {
  try {
    return (
      new Intl.DateTimeFormat(locale, { timeZoneName: "short", timeZone })
        .formatToParts(date)
        .find((part) => part.type === "timeZoneName")?.value ?? ""
    );
  } catch {
    return "";
  }
}

/**
 * Short zone name at a given instant, e.g. "IST", "PST"/"PDT", "GMT+1".
 * en-IN knows IST but renders most other zones as GMT offsets, while en-US
 * knows the North American names; prefer whichever is a real abbreviation.
 */
export function timeZoneAbbreviation(
  timeZone?: string,
  at: Date = new Date(),
): string {
  const local = zoneNameFor(LOCALE, at, timeZone);
  if (local && !/^(GMT|UTC)[+-]/.test(local)) return local;
  const us = zoneNameFor("en-US", at, timeZone);
  if (us && !/^(GMT|UTC)[+-]/.test(us)) return us;
  return local || us;
}

function withZone(text: string, date: Date, timeZone?: string): string {
  const zone = timeZoneAbbreviation(timeZone, date);
  return zone ? `${text} ${zone}` : text;
}

/** "Mon, 3 Mar, 9:00 am IST" */
export function formatDateTime(
  value: string | Date | null | undefined,
  timeZone?: string,
): string {
  if (!value) return "—";
  const date = toDate(value);
  if (!isValid(date)) return "—";
  const text = new Intl.DateTimeFormat(LOCALE, {
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
  return withZone(text, date, timeZone);
}

/** "3 Mar 2025" */
export function formatDate(
  value: string | Date | null | undefined,
  timeZone?: string,
): string {
  if (!value) return "—";
  const date = toDate(value);
  if (!isValid(date)) return "—";
  return new Intl.DateTimeFormat(LOCALE, {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone,
  }).format(date);
}

/** "9:00 am IST" */
export function formatTime(value: string | Date, timeZone?: string): string {
  const date = toDate(value);
  if (!isValid(date)) return String(value);
  const text = new Intl.DateTimeFormat(LOCALE, {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
  return withZone(text, date, timeZone);
}

/** "9:00 am", for places that already state the zone once. */
export function formatClock(value: string | Date, timeZone?: string): string {
  const date = toDate(value);
  if (!isValid(date)) return String(value);
  return new Intl.DateTimeFormat(LOCALE, {
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(date);
}

/** "90" → "1 h 30 min" */
export function formatDuration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} min`;
}

/** Hour of day (0–23) of an instant in the given zone. */
export function hourOfDay(value: string | Date, timeZone?: string): number {
  const hour = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(toDate(value));
  return Number.parseInt(hour, 10);
}

/** The runtime's IANA zone, e.g. "Asia/Kolkata". */
export function currentTimeZone(): string {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
  } catch {
    return "UTC";
  }
}

/** Calendar date (YYYY-MM-DD) of an instant in the given zone. */
export function dayKey(value: string | Date, timeZone?: string): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(toDate(value));
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

/**
 * Label for a calendar-date key produced by `dayKey`. The key is already a
 * zone-local date, so it is formatted as a plain date (in UTC) to avoid any
 * further shifting.
 */
export function dayLabel(key: string): string {
  const date = new Date(`${key}T12:00:00Z`);
  if (!isValid(date)) return key;
  return new Intl.DateTimeFormat(LOCALE, {
    weekday: "long",
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(date);
}

/** Group items with a `start` instant by their calendar day in `timeZone`. */
export function groupByDay<T extends { start: string }>(
  items: readonly T[],
  timeZone?: string,
): Array<[string, T[]]> {
  const map = new Map<string, T[]>();
  for (const item of items) {
    const key = dayKey(item.start, timeZone);
    const list = map.get(key);
    if (list) list.push(item);
    else map.set(key, [item]);
  }
  return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
}

export function titleCase(value: string): string {
  return value
    .toLowerCase()
    .split(/[\s_-]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");
}

export function bpsToPercent(bps: number): string {
  return `${(bps / 100).toFixed(2)}%`;
}

export function isoDaysFromNow(days: number, now: number = Date.now()): string {
  return new Date(now + days * 24 * 60 * 60 * 1000).toISOString();
}

export function toMinor(major: string | number): number {
  const value = typeof major === "number" ? major : Number.parseFloat(major);
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100);
}
