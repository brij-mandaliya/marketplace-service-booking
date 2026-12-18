// Central place for build-time configuration. NEXT_PUBLIC_* values must be
// referenced literally so Next.js can inline them into client bundles.

/** Test mode (simulated payments, demo credentials) is strictly opt-in. */
export const TEST_MODE = process.env.NEXT_PUBLIC_TEST_MODE === "true";

/**
 * Relative by default: Next.js proxies `/api/v1/*` to the API container, so
 * the browser can use the app from any hostname without CORS or port coupling.
 */
export const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "/api/v1";

/** Public origin, used for robots.txt and sitemap.xml. */
export const SITE_URL = (
  process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"
).replace(/\/+$/, "");

/** Name of the non-secret marker cookie the middleware uses for routing. */
export const SESSION_MARKER_COOKIE = "sb_session";

/** Page routes that require a signed-in session (checked by middleware). */
export const PROTECTED_PREFIXES = [
  "/admin",
  "/vendor",
  "/bookings",
  "/mock-checkout",
] as const;

/** Allowed off-site checkout origin. */
export const STRIPE_CHECKOUT_ORIGIN = "https://checkout.stripe.com";

/** Allowed off-site Stripe Connect onboarding origin. */
export const STRIPE_CONNECT_ORIGIN = "https://connect.stripe.com";
