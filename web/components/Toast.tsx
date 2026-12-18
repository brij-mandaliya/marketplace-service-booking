"use client";

import { useEffect } from "react";

import { Icon } from "@/components/icons";
import { cn } from "@/components/ui";

const SUCCESS_MS = 6000;

/**
 * Result of an action, pinned to the viewport so it is seen wherever the
 * triggering row was. Errors stay until dismissed.
 */
export function Toast({
  tone,
  title,
  children,
  onDismiss,
}: {
  tone: "success" | "error";
  title?: string;
  children: string;
  onDismiss: () => void;
}) {
  useEffect(() => {
    if (tone !== "success") return;
    const timer = window.setTimeout(onDismiss, SUCCESS_MS);
    return () => window.clearTimeout(timer);
  }, [tone, children, onDismiss]);

  return (
    <div className="pointer-events-none fixed inset-x-4 bottom-4 z-40 flex justify-center sm:bottom-6">
      <div
        role={tone === "error" ? "alert" : "status"}
        className={cn(
          "pointer-events-auto flex w-full max-w-md animate-sheet-in items-start gap-3 rounded-xl py-2 pl-4 pr-2 text-sm text-white shadow-overlay",
          tone === "error" ? "bg-red-800" : "bg-brand-900",
        )}
      >
        <Icon
          name={tone === "error" ? "alert" : "check"}
          className={cn(
            "mt-2 h-5 w-5",
            tone === "error" ? "text-red-200" : "text-saffron-400",
          )}
        />
        <div className="min-w-0 flex-1 py-2">
          {title ? <p className="font-semibold">{title}</p> : null}
          <p className="[overflow-wrap:anywhere]">{children}</p>
        </div>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss message"
          className="grid h-9 w-9 shrink-0 place-items-center rounded-lg text-white/70 transition-colors hover:bg-white/10 hover:text-white focus-visible:outline-white"
        >
          <Icon name="close" className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}
