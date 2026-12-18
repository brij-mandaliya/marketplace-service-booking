"use client";

import { useEffect } from "react";

import { Alert, Button, ButtonLink } from "@/components/ui";

export function RouteError({
  error,
  reset,
  title = "Something went wrong",
  backHref = "/",
  backLabel = "Back to catalog",
}: {
  error: Error & { digest?: string };
  reset: () => void;
  title?: string;
  backHref?: string;
  backLabel?: string;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="shell max-w-2xl space-y-4 py-16">
      <Alert tone="error" title={title}>
        {error.message && process.env.NODE_ENV !== "production"
          ? error.message
          : "An unexpected error occurred. Please try again."}
        {error.digest ? (
          <span className="mt-1 block text-xs opacity-80">
            Reference: {error.digest}
          </span>
        ) : null}
      </Alert>
      <div className="flex gap-2">
        <Button onClick={() => reset()}>Try again</Button>
        <ButtonLink href={backHref} variant="outline">
          {backLabel}
        </ButtonLink>
      </div>
    </div>
  );
}
