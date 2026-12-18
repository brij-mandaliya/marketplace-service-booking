"use client";

import { RouteError } from "@/components/RouteError";

export default function ServiceError({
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
      title="This service could not be displayed"
    />
  );
}
