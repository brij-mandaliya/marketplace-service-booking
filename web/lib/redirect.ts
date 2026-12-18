import { STRIPE_CHECKOUT_ORIGIN } from "@/lib/config";

/**
 * Returns `next` only when it is a same-origin path ("/foo"), otherwise
 * `fallback`. Rejects protocol-relative ("//evil.com"), backslash tricks
 * ("/\\evil.com"), absolute URLs, and control characters that browsers strip.
 */
export function safeNextPath(
  next: string | null | undefined,
  fallback: string,
): string {
  if (!next || typeof next !== "string") return fallback;
  // Browsers drop tabs/newlines inside URLs, so "/\t/evil.com" becomes "//evil.com".
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/.test(next)) return fallback;
  if (!next.startsWith("/")) return fallback;
  if (next.startsWith("//") || next.startsWith("/\\")) return fallback;
  if (next.includes("\\")) return fallback;
  try {
    // Final guard: resolving against a dummy origin must not change origin.
    const base = "http://same-origin.invalid";
    const resolved = new URL(next, base);
    if (resolved.origin !== base) return fallback;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}

export type RedirectTarget =
  | { kind: "internal"; path: string }
  | { kind: "external"; url: string };

interface ResolveOptions {
  /** Origin of the current page, e.g. window.location.origin. */
  origin: string;
  /** Extra off-site origins to allow (exact match, https only). */
  allowedOrigins?: readonly string[];
  /**
   * In test mode the API builds mock URLs from its own WEB_URL setting, which
   * may not match the host the browser is using. Accept those by path.
   */
  internalPathPrefixes?: readonly string[];
}

/**
 * Validates a URL returned by the API before navigating to it. Same-origin
 * URLs become client-side navigations; allow-listed origins become full
 * navigations; anything else yields null.
 */
export function resolveRedirect(
  url: string | null | undefined,
  options: ResolveOptions,
): RedirectTarget | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url, options.origin);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
  if (parsed.username || parsed.password) return null;

  const path = `${parsed.pathname}${parsed.search}${parsed.hash}`;
  if (parsed.origin === options.origin) {
    return { kind: "internal", path };
  }
  if (
    parsed.protocol === "https:" &&
    (options.allowedOrigins ?? []).includes(parsed.origin)
  ) {
    return { kind: "external", url: parsed.toString() };
  }
  if (
    options.internalPathPrefixes?.some((prefix) =>
      parsed.pathname.startsWith(prefix),
    )
  ) {
    return { kind: "internal", path };
  }
  return null;
}

/** Checkout URLs: same-origin or Stripe Checkout only. */
export function resolveCheckoutUrl(
  url: string | null | undefined,
  origin: string,
  testMode: boolean,
): RedirectTarget | null {
  return resolveRedirect(url, {
    origin,
    allowedOrigins: [STRIPE_CHECKOUT_ORIGIN],
    internalPathPrefixes: testMode ? ["/mock-checkout/"] : undefined,
  });
}

interface Navigator {
  push: (path: string) => void;
}

/**
 * Navigates to a validated target. Returns false (and does nothing) when the
 * URL was rejected so callers can surface an error.
 */
export function navigateTo(
  target: RedirectTarget | null,
  router: Navigator,
): boolean {
  if (!target) return false;
  if (target.kind === "internal") {
    router.push(target.path);
  } else {
    window.location.assign(target.url);
  }
  return true;
}
