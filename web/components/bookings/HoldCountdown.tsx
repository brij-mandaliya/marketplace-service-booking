"use client";

import { useNow } from "@/lib/use-now";

/** Live time left on an unpaid slot. Ticks alone so its parent does not. */
export function HoldCountdown({ expiresAt }: { expiresAt: string }) {
  const now = useNow(1000);
  const left = Math.max(0, new Date(expiresAt).getTime() - now);
  const minutes = Math.floor(left / 60_000);
  const seconds = Math.floor((left % 60_000) / 1000);

  if (left === 0) return <span>The hold has run out</span>;
  return (
    <span role="timer" className="tabular-nums">
      {minutes}:{String(seconds).padStart(2, "0")} left to pay
    </span>
  );
}
