import { SESSION_MARKER_COOKIE } from "@/lib/config";

// The refresh token lives in an HttpOnly cookie scoped to /api/v1/auth, so
// page-route middleware cannot see it. This non-secret marker only tells the
// middleware "a session probably exists"; the API still enforces auth.

const MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export function setSessionMarker(): void {
  if (typeof document === "undefined") return;
  const secure =
    typeof window !== "undefined" && window.location.protocol === "https:"
      ? "; Secure"
      : "";
  document.cookie = `${SESSION_MARKER_COOKIE}=1; Path=/; Max-Age=${MAX_AGE_SECONDS}; SameSite=Lax${secure}`;
}

export function clearSessionMarker(): void {
  if (typeof document === "undefined") return;
  document.cookie = `${SESSION_MARKER_COOKIE}=; Path=/; Max-Age=0; SameSite=Lax`;
}

/** True when this browser has (probably) got a session worth restoring. */
export function hasSessionMarker(): boolean {
  if (typeof document === "undefined") return false;
  return document.cookie
    .split(";")
    .some((part) => part.trim().startsWith(`${SESSION_MARKER_COOKIE}=1`));
}
