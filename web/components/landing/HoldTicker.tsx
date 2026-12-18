"use client";

import { useEffect, useState } from "react";

import { HOLD_MINUTES } from "@/components/landing/content";

const FULL = HOLD_MINUTES * 60;

/**
 * A decorative countdown that runs down from the hold length and starts
 * over. It stays still for people who prefer reduced motion.
 */
export function HoldTicker({ startAt = FULL - 34 }: { startAt?: number }) {
  const [left, setLeft] = useState(startAt);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setInterval(() => {
      setLeft((value) => (value <= 1 ? FULL : value - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const minutes = Math.floor(left / 60);
  const seconds = String(left % 60).padStart(2, "0");
  return (
    <span className="tabular-nums" aria-hidden="true">
      {minutes}:{seconds}
    </span>
  );
}
