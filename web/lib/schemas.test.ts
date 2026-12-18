import { describe, expect, it } from "vitest";

import {
  availabilitySchema,
  serviceFormSchema,
  toAvailabilityRules,
  toServiceInput,
} from "@/lib/schemas";

const validService = {
  title: "Deep cleaning",
  category: "Home Cleaning",
  duration: "90",
  price: "1500.50",
  currency: "INR",
  description: "",
};

describe("serviceFormSchema", () => {
  it("accepts a valid service and converts it", () => {
    const parsed = serviceFormSchema.parse(validService);
    expect(toServiceInput(parsed)).toEqual({
      title: "Deep cleaning",
      category: "Home Cleaning",
      duration_minutes: 90,
      price_minor: 150050,
      currency: "INR",
      description: "",
    });
  });

  it.each([
    ["title", "ab"],
    ["title", "x".repeat(161)],
    ["category", "a"],
    ["category", "x".repeat(61)],
    ["duration", "0"],
    ["duration", "1441"],
    ["duration", "1.5"],
    ["price", "0.99"],
    ["price", "10000000.01"],
    ["price", "12.345"],
    ["currency", "inr"],
    ["currency", "RUPEE"],
    ["description", "x".repeat(8001)],
  ])("rejects %s=%j", (field, value) => {
    const result = serviceFormSchema.safeParse({ ...validService, [field]: value });
    expect(result.success).toBe(false);
  });

  it("accepts the boundary values", () => {
    expect(
      serviceFormSchema.safeParse({
        ...validService,
        duration: "1440",
        price: "1",
      }).success,
    ).toBe(true);
    expect(
      serviceFormSchema.safeParse({ ...validService, price: "10000000" }).success,
    ).toBe(true);
  });
});

describe("availabilitySchema", () => {
  const day = (enabled: boolean, start = "09:00", end = "17:00") => ({
    enabled,
    start,
    end,
  });
  const week = () => Array.from({ length: 7 }, (_, i) => day(i < 5));

  it("accepts a normal week and maps weekdays (Monday = 0)", () => {
    const parsed = availabilitySchema.parse({ days: week(), timezone: "Asia/Kolkata" });
    const rules = toAvailabilityRules(parsed);
    expect(rules).toHaveLength(5);
    expect(rules[0]).toEqual({
      weekday: 0,
      start_time: "09:00:00",
      end_time: "17:00:00",
      timezone: "Asia/Kolkata",
    });
  });

  it("requires end after start on enabled days only", () => {
    const days = week();
    days[2] = day(true, "18:00", "09:00");
    days[6] = day(false, "18:00", "09:00");
    const result = availabilitySchema.safeParse({ days, timezone: "UTC" });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues).toHaveLength(1);
      expect(result.error.issues[0].path).toEqual(["days", 2, "end"]);
    }
  });

  it("rejects equal start and end", () => {
    const days = week();
    days[0] = day(true, "10:00", "10:00");
    expect(availabilitySchema.safeParse({ days, timezone: "UTC" }).success).toBe(false);
  });

  it("rejects unknown timezones", () => {
    expect(
      availabilitySchema.safeParse({ days: week(), timezone: "Mars/Olympus" }).success,
    ).toBe(false);
  });
});
