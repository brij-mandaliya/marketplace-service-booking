import { describe, expect, it, vi } from "vitest";

import {
  navigateTo,
  resolveCheckoutUrl,
  resolveRedirect,
  safeNextPath,
} from "@/lib/redirect";

describe("safeNextPath", () => {
  const fallback = "/bookings";

  it.each([
    ["/vendor", "/vendor"],
    ["/services/abc?x=1#top", "/services/abc?x=1#top"],
    ["/", "/"],
  ])("allows same-origin path %s", (input, expected) => {
    expect(safeNextPath(input, fallback)).toBe(expected);
  });

  it.each([
    null,
    undefined,
    "",
    "//evil.com",
    "//evil.com/path",
    "/\\evil.com",
    "/\\/evil.com",
    "\\\\evil.com",
    "https://evil.com",
    "http://evil.com/",
    "javascript:alert(1)",
    "evil.com",
    "/\t/evil.com",
    "/\n/evil.com",
    " /x",
  ])("rejects %j", (input) => {
    expect(safeNextPath(input as string | null | undefined, fallback)).toBe(
      fallback,
    );
  });
});

describe("resolveCheckoutUrl", () => {
  const origin = "https://shop.example";

  it("turns same-origin URLs into internal paths", () => {
    expect(
      resolveCheckoutUrl("https://shop.example/mock-checkout/1?session=a", origin, false),
    ).toEqual({ kind: "internal", path: "/mock-checkout/1?session=a" });
  });

  it("allows Stripe Checkout over https", () => {
    expect(
      resolveCheckoutUrl("https://checkout.stripe.com/c/pay/cs_test_123", origin, false),
    ).toEqual({
      kind: "external",
      url: "https://checkout.stripe.com/c/pay/cs_test_123",
    });
  });

  it.each([
    "https://evil.com/checkout",
    "http://checkout.stripe.com/c/pay",
    "https://checkout.stripe.com.evil.com/c",
    "https://user:pass@checkout.stripe.com/c",
    "javascript:alert(1)",
    "data:text/html,hi",
    "",
    null,
  ])("rejects %j", (url) => {
    expect(resolveCheckoutUrl(url, origin, false)).toBeNull();
  });

  it("accepts cross-host mock checkout paths only in test mode", () => {
    const url = "http://localhost:3156/mock-checkout/42?session=x";
    expect(resolveCheckoutUrl(url, origin, false)).toBeNull();
    expect(resolveCheckoutUrl(url, origin, true)).toEqual({
      kind: "internal",
      path: "/mock-checkout/42?session=x",
    });
  });
});

describe("resolveRedirect", () => {
  it("honours an explicit allow-list", () => {
    expect(
      resolveRedirect("https://connect.stripe.com/setup/e/acct_1", {
        origin: "https://shop.example",
        allowedOrigins: ["https://connect.stripe.com"],
      }),
    ).toEqual({ kind: "external", url: "https://connect.stripe.com/setup/e/acct_1" });
  });
});

describe("navigateTo", () => {
  it("pushes internal paths through the router", () => {
    const push = vi.fn();
    expect(navigateTo({ kind: "internal", path: "/x" }, { push })).toBe(true);
    expect(push).toHaveBeenCalledWith("/x");
  });

  it("returns false and does nothing for rejected targets", () => {
    const push = vi.fn();
    expect(navigateTo(null, { push })).toBe(false);
    expect(push).not.toHaveBeenCalled();
  });

  it("uses a full navigation for external targets", () => {
    const assign = vi.fn();
    vi.stubGlobal("window", { location: { assign } });
    try {
      navigateTo({ kind: "external", url: "https://checkout.stripe.com/c" }, {
        push: vi.fn(),
      });
      expect(assign).toHaveBeenCalledWith("https://checkout.stripe.com/c");
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
