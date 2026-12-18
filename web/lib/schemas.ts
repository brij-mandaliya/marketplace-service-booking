import { z } from "zod";

import { toMinor } from "@/lib/format";

// Limits mirror app/modules/catalog/schemas.py (ServiceCreateRequest).
export const SERVICE_LIMITS = {
  categoryMin: 2,
  categoryMax: 60,
  titleMin: 3,
  titleMax: 160,
  descriptionMax: 8000,
  durationMin: 1,
  durationMax: 1440,
  priceMinorMin: 100,
  priceMinorMax: 1_000_000_000,
} as const;

/** Form values are kept as strings; `toServiceInput` converts them. */
export const serviceFormSchema = z.object({
  title: z
    .string()
    .trim()
    .min(SERVICE_LIMITS.titleMin, `Title must be at least ${SERVICE_LIMITS.titleMin} characters`)
    .max(SERVICE_LIMITS.titleMax, `Title must be at most ${SERVICE_LIMITS.titleMax} characters`),
  category: z
    .string()
    .trim()
    .min(SERVICE_LIMITS.categoryMin, `Category must be at least ${SERVICE_LIMITS.categoryMin} characters`)
    .max(SERVICE_LIMITS.categoryMax, `Category must be at most ${SERVICE_LIMITS.categoryMax} characters`),
  duration: z.string().refine((value) => {
    if (!/^\d+$/.test(value.trim())) return false;
    const minutes = Number(value);
    return (
      minutes >= SERVICE_LIMITS.durationMin &&
      minutes <= SERVICE_LIMITS.durationMax
    );
  }, `Duration must be a whole number between ${SERVICE_LIMITS.durationMin} and ${SERVICE_LIMITS.durationMax} minutes`),
  price: z.string().refine((value) => {
    const trimmed = value.trim();
    if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return false;
    const minor = toMinor(trimmed);
    return (
      minor >= SERVICE_LIMITS.priceMinorMin &&
      minor <= SERVICE_LIMITS.priceMinorMax
    );
  }, "Enter a price between 1.00 and 10,000,000.00 (up to 2 decimals)"),
  currency: z
    .string()
    .regex(/^[A-Z]{3}$/, "Use a 3-letter currency code"),
  description: z
    .string()
    .max(SERVICE_LIMITS.descriptionMax, `Description must be at most ${SERVICE_LIMITS.descriptionMax} characters`),
});

export type ServiceFormValues = z.infer<typeof serviceFormSchema>;

export function toServiceInput(values: ServiceFormValues) {
  return {
    title: values.title.trim(),
    category: values.category.trim(),
    duration_minutes: Number(values.duration),
    price_minor: toMinor(values.price.trim()),
    description: values.description,
    currency: values.currency,
  };
}

// ---------------------------------------------------------------------------
// Availability
// ---------------------------------------------------------------------------

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function isValidTimeZone(value: string): boolean {
  if (!value) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

export const availabilityDaySchema = z
  .object({
    enabled: z.boolean(),
    start: z.string(),
    end: z.string(),
  })
  .superRefine((day, ctx) => {
    if (!day.enabled) return;
    if (!HHMM.test(day.start)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["start"],
        message: "Enter a start time (HH:MM)",
      });
      return;
    }
    if (!HHMM.test(day.end)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end"],
        message: "Enter an end time (HH:MM)",
      });
      return;
    }
    // Zero-padded HH:MM strings compare correctly as text.
    if (day.end <= day.start) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["end"],
        message: "End time must be after start time",
      });
    }
  });

export const availabilitySchema = z.object({
  days: z.array(availabilityDaySchema).length(7),
  timezone: z
    .string()
    .min(1, "Choose a timezone")
    .max(64)
    .refine(isValidTimeZone, "Choose a valid IANA timezone"),
});

export type AvailabilityFormValues = z.infer<typeof availabilitySchema>;

export function toAvailabilityRules(values: AvailabilityFormValues) {
  return values.days
    .map((day, weekday) => ({ day, weekday }))
    .filter(({ day }) => day.enabled)
    .map(({ day, weekday }) => ({
      weekday,
      start_time: `${day.start}:00`,
      end_time: `${day.end}:00`,
      timezone: values.timezone,
    }));
}
