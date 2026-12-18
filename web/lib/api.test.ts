import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  ApiError,
  __resetAuthStateForTests,
  api,
  getAccessToken,
  onSessionExpired,
  refreshAccessToken,
  setAccessToken,
} from "@/lib/api";

function json(status: number, body: unknown, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json", ...headers },
  });
}

function problem(status: number, detail: string) {
  return new Response(
    JSON.stringify({ type: "about:blank", title: "Error", status, detail }),
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
}

type Handler = (url: string, init: RequestInit) => Response | Promise<Response>;

function installFetch(handler: Handler) {
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) =>
    handler(String(input), init ?? {}),
  );
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function bearer(init: RequestInit): string | null {
  return new Headers(init.headers).get("Authorization");
}

const refreshCalls = (mock: ReturnType<typeof installFetch>) =>
  mock.mock.calls.filter(([url]) => String(url).endsWith("/auth/refresh"));

beforeEach(() => {
  __resetAuthStateForTests();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("refresh request", () => {
  it("uses the cookie transport and stores the new token in memory", async () => {
    const fetchMock = installFetch((url, init) => {
      expect(url).toBe("/api/v1/auth/refresh");
      expect(init.method).toBe("POST");
      expect(init.body).toBe("{}");
      expect(init.credentials).toBe("same-origin");
      expect(new Headers(init.headers).get("X-Auth-Transport")).toBe("cookie");
      return json(200, {
        access_token: "fresh",
        refresh_token: null,
        token_type: "bearer",
        expires_in: 900,
      });
    });

    const result = await refreshAccessToken();
    expect(result).toEqual({ status: "ok", accessToken: "fresh" });
    expect(getAccessToken()).toBe("fresh");
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });
});

describe("api() 401 handling", () => {
  it("single-flights concurrent refreshes and retries every request", async () => {
    setAccessToken("stale");
    let resolveRefresh: (() => void) | null = null;
    const fetchMock = installFetch((url, init) => {
      if (url.endsWith("/auth/refresh")) {
        return new Promise<Response>((resolve) => {
          resolveRefresh = () =>
            resolve(
              json(200, {
                access_token: "fresh",
                refresh_token: null,
                token_type: "bearer",
                expires_in: 900,
              }),
            );
        });
      }
      return bearer(init) === "Bearer fresh"
        ? json(200, { url })
        : problem(401, "Token expired");
    });

    const pending = Promise.all([
      api<{ url: string }>("/a"),
      api<{ url: string }>("/b"),
      api<{ url: string }>("/c"),
    ]);
    // Let all three hit 401 and queue on the same refresh.
    await vi.waitFor(() => expect(resolveRefresh).not.toBeNull());
    await new Promise((r) => setTimeout(r, 0));
    resolveRefresh!();

    const results = await pending;
    expect(results.map((r) => r.url)).toEqual([
      "/api/v1/a",
      "/api/v1/b",
      "/api/v1/c",
    ]);
    expect(refreshCalls(fetchMock)).toHaveLength(1);
  });

  it("treats a 401 from refresh as logged out and notifies listeners", async () => {
    setAccessToken("stale");
    const expired = vi.fn();
    onSessionExpired(expired);
    installFetch((url) =>
      url.endsWith("/auth/refresh")
        ? problem(401, "Refresh token missing")
        : problem(401, "Token expired"),
    );

    await expect(api("/bookings")).rejects.toMatchObject({
      status: 401,
      message: "Token expired",
    });
    expect(expired).toHaveBeenCalledTimes(1);
    expect(getAccessToken()).toBeNull();
  });

  it("does NOT log out when refresh fails with a network error", async () => {
    setAccessToken("stale");
    const expired = vi.fn();
    onSessionExpired(expired);
    installFetch((url) => {
      if (url.endsWith("/auth/refresh")) throw new TypeError("Failed to fetch");
      return problem(401, "Token expired");
    });

    const error = await api("/bookings").catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(0);
    expect((error as ApiError).retryable).toBe(true);
    expect(expired).not.toHaveBeenCalled();
    expect(getAccessToken()).toBe("stale");
  });

  it("does NOT log out when refresh returns 5xx", async () => {
    setAccessToken("stale");
    const expired = vi.fn();
    onSessionExpired(expired);
    installFetch((url) =>
      url.endsWith("/auth/refresh")
        ? problem(503, "Database unavailable")
        : problem(401, "Token expired"),
    );

    await expect(api("/bookings")).rejects.toMatchObject({
      status: 503,
      message: "Database unavailable",
    });
    expect(expired).not.toHaveBeenCalled();
  });

  it("does not refresh when skipRefresh is set", async () => {
    const fetchMock = installFetch(() => problem(401, "Invalid credentials"));
    await expect(
      api("/auth/login", { method: "POST", body: {}, auth: false, skipRefresh: true }),
    ).rejects.toMatchObject({ status: 401, message: "Invalid credentials" });
    expect(refreshCalls(fetchMock)).toHaveLength(0);
  });
});

describe("cross-tab lock", () => {
  it("serializes refresh through navigator.locks", async () => {
    const request = vi.fn(
      async (_name: string, _opts: unknown, cb: () => Promise<unknown>) => cb(),
    );
    vi.stubGlobal("navigator", { locks: { request } });
    installFetch(() =>
      json(200, {
        access_token: "fresh",
        refresh_token: null,
        token_type: "bearer",
        expires_in: 900,
      }),
    );

    await refreshAccessToken();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request.mock.calls[0][0]).toBe("sb-refresh");
  });

  it("reuses a token obtained while waiting for the lock", async () => {
    setAccessToken("stale");
    const request = vi.fn(
      async (_name: string, _opts: unknown, cb: () => Promise<unknown>) => {
        // Someone else refreshed while we waited for the lock.
        setAccessToken("from-other-caller");
        return cb();
      },
    );
    vi.stubGlobal("navigator", { locks: { request } });
    const fetchMock = installFetch(() => {
      throw new Error("should not hit the network");
    });

    const result = await refreshAccessToken("stale");
    expect(result).toEqual({ status: "ok", accessToken: "from-other-caller" });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("errors", () => {
  it("wraps network failures as retryable ApiError(status 0)", async () => {
    installFetch(() => {
      throw new TypeError("Failed to fetch");
    });
    await expect(api("/services", { auth: false })).rejects.toMatchObject({
      status: 0,
      retryable: true,
    });
  });

  it("surfaces RFC 7807 detail for 409 and 429", async () => {
    installFetch(() =>
      problem(409, "You already have 3 unpaid bookings. Pay or cancel one first."),
    );
    await expect(api("/bookings", { method: "POST", body: {} })).rejects.toMatchObject({
      status: 409,
      message: "You already have 3 unpaid bookings. Pay or cancel one first.",
    });
  });

  it("joins FastAPI validation error messages", async () => {
    installFetch(() =>
      json(422, { detail: [{ msg: "field required" }, { msg: "too short" }] }),
    );
    await expect(api("/x", { auth: false })).rejects.toMatchObject({
      status: 422,
      message: "field required; too short",
    });
  });
});
