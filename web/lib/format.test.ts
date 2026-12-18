import { describe, expect, it } from "vitest";

import {
  dayKey,
  dayLabel,
  formatDate,
  formatClock,
  formatDateTime,
  formatDuration,
  formatMoney,
  formatTime,
  groupByDay,
  hourOfDay,
  timeZoneAbbreviation,
  toMinor,
} from "@/lib/format";

const KOLKATA = "Asia/Kolkata";
const LA = "America/Los_Angeles";

describe("dayKey", () => {
  it("groups by the calendar day in the display timezone, not UTC", () => {
    // 20:00Z on 15 Jan is 01:30 on 16 Jan in India and 12:00 on 15 Jan in LA.
    const instant = "2025-01-15T20:00:00Z";
    expect(dayKey(instant, "UTC")).toBe("2025-01-15");
    expect(dayKey(instant, KOLKATA)).toBe("2025-01-16");
    expect(dayKey(instant, LA)).toBe("2025-01-15");
  });

  it("handles the LA side of midnight", () => {
    // 05:00Z on 16 Jan is 21:00 on 15 Jan in LA (PST, UTC-8).
    expect(dayKey("2025-01-16T05:00:00Z", LA)).toBe("2025-01-15");
    expect(dayKey("2025-01-16T05:00:00Z", KOLKATA)).toBe("2025-01-16");
  });
});

describe("groupByDay", () => {
  const slots = [
    { start: "2025-01-15T03:30:00Z", end: "2025-01-15T04:30:00Z" }, // 09:00 IST 15th
    { start: "2025-01-15T19:00:00Z", end: "2025-01-15T20:00:00Z" }, // 00:30 IST 16th
    { start: "2025-01-16T04:00:00Z", end: "2025-01-16T05:00:00Z" }, // 09:30 IST 16th
  ];

  it("buckets early-morning IST slots under the IST day", () => {
    const groups = groupByDay(slots, KOLKATA);
    expect(groups.map(([key, items]) => [key, items.length])).toEqual([
      ["2025-01-15", 1],
      ["2025-01-16", 2],
    ]);
  });

  it("buckets differently for Los Angeles", () => {
    const groups = groupByDay(slots, LA);
    // In LA: 14th 19:30, 15th 11:00, 15th 20:00.
    expect(groups.map(([key, items]) => [key, items.length])).toEqual([
      ["2025-01-14", 1],
      ["2025-01-15", 2],
    ]);
  });

  it("returns groups in chronological order", () => {
    const groups = groupByDay([...slots].reverse(), KOLKATA);
    expect(groups.map(([key]) => key)).toEqual(["2025-01-15", "2025-01-16"]);
  });
});

describe("dayLabel", () => {
  it("labels a day key without shifting it", () => {
    expect(dayLabel("2025-01-16")).toMatch(/Thursday/);
    expect(dayLabel("2025-01-16")).toMatch(/16/);
  });
});

describe("time formatting", () => {
  it("shows IST for Asia/Kolkata", () => {
    const text = formatTime("2025-01-15T20:00:00Z", KOLKATA);
    expect(text).toMatch(/^1:30\s?am IST$/i);
  });

  it("shows a Pacific abbreviation for Los Angeles (PST in winter, PDT in summer)", () => {
    expect(formatTime("2025-01-15T17:30:00Z", LA)).toMatch(/^9:30\s?am PST$/i);
    expect(formatTime("2025-07-15T16:30:00Z", LA)).toMatch(/^9:30\s?am PDT$/i);
  });

  it("formatDateTime includes the weekday, date and zone", () => {
    const text = formatDateTime("2025-01-15T20:00:00Z", KOLKATA);
    expect(text).toMatch(/Thu/);
    expect(text).toMatch(/16/);
    expect(text).toMatch(/IST$/);
    expect(formatDateTime("2025-01-15T20:00:00Z", LA)).toMatch(/Wed.*15.*PST$/);
  });

  it("formatDate respects the timezone", () => {
    expect(formatDate("2025-01-15T20:00:00Z", KOLKATA)).toMatch(/16 Jan 2025/);
    expect(formatDate("2025-01-15T20:00:00Z", LA)).toMatch(/15 Jan 2025/);
  });

  it("returns a dash for empty or invalid values", () => {
    expect(formatDateTime(null)).toBe("—");
    expect(formatDateTime("not-a-date")).toBe("—");
    expect(formatDate(undefined)).toBe("—");
  });

  it("abbreviates zones", () => {
    expect(timeZoneAbbreviation(KOLKATA)).toBe("IST");
    expect(timeZoneAbbreviation("UTC")).toBe("UTC");
  });
});

describe("money", () => {
  it("formats minor units", () => {
    expect(formatMoney(150000, "INR")).toMatch(/1,500/);
  });

  it("converts major to minor units without float drift", () => {
    expect(toMinor("19.99")).toBe(1999);
    expect(toMinor(0.1 + 0.2)).toBe(30);
    expect(toMinor("abc")).toBe(0);
  });
});

describe("slot display helpers", () => {
  it("formats a clock time without the zone", () => {
    expect(formatClock("2025-03-03T03:30:00Z", KOLKATA)).toMatch(/^9:00\s?am$/i);
  });

  it("formats durations in hours and minutes", () => {
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(60)).toBe("1 h");
    expect(formatDuration(90)).toBe("1 h 30 min");
  });

  it("reads the hour in the display timezone, with midnight as 0", () => {
    expect(hourOfDay("2025-01-15T18:30:00Z", KOLKATA)).toBe(0);
    expect(hourOfDay("2025-01-15T18:30:00Z", LA)).toBe(10);
  });
});
