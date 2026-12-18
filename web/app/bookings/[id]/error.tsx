"use client";

import { RouteError } from "@/components/RouteError";

export default function BookingError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteError
      error={error}
      reset={reset}
      title="This booking could not be displayed"
      backHref="/bookings"
      backLabel="Back to bookings"
    />
  );
}
