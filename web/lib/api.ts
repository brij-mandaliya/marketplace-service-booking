import { API_URL } from "@/lib/config";
import { clearSessionMarker, setSessionMarker } from "@/lib/session-marker";

/**
 * Auth model
 * - The access token lives only in this module's memory.
 * - The refresh token is an HttpOnly cookie (`sb_refresh`, Path=/api/v1/auth)
 *   that the API sets when a request carries `X-Auth-Transport: cookie`.
 * - Refreshes are serialized across tabs with the Web Locks API (fallback:
 *   in-tab single-flight), because the backend rotates refresh tokens and
 *   treats reuse as theft.
 * - Only a 401 from /auth/refresh means the session is gone. Network errors
 *   and 5xx responses are surfaced as retryable errors and keep the session.
 */

export const AUTH_TRANSPORT_HEADER = "X-Auth-Transport";
export const AUTH_TRANSPORT_VALUE = "cookie";
export const REFRESH_LOCK_NAME = "sb-refresh";

/** Pre-cookie builds kept tokens here; removed on startup. */
export const LEGACY_STORAGE_KEYS = ["sb_access_token", "sb_refresh_token"];

export class ApiError extends Error {
  status: number;
  title: string;
  type: string;
  requestId?: string;
  details?: unknown;

  constructor(
    message: string,
    options: {
      status: number;
      title?: string;
      type?: string;
      requestId?: string;
      details?: unknown;
    },
  ) {
    super(message);
    this.name = "ApiError";
    this.status = options.status;
    this.title = options.title ?? "Request failed";
    this.type = options.type ?? "about:blank";
    this.requestId = options.requestId;
    this.details = options.details;
  }

  /** True for network failures and 5xx responses: worth retrying. */
  get retryable(): boolean {
    return this.status === 0 || this.status >= 500;
  }
}

export function isNetworkOrServerError(error: unknown): boolean {
  return error instanceof ApiError && error.retryable;
}

/** Human-readable message for any thrown value (prefers RFC 7807 `detail`). */
export function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    if (error.status === 429) {
      return error.message && error.message !== "Too Many Requests"
        ? error.message
        : "Too many requests. Please wait a moment and try again.";
    }
    return error.message || fallback;
  }
  if (error instanceof Error && error.message) return error.message;
  return fallback;
}

function networkError(cause: unknown): ApiError {
  return new ApiError(
    "Could not reach the server. Check your connection and try again.",
    {
      status: 0,
      title: "Network error",
      details: cause instanceof Error ? cause.message : undefined,
    },
  );
}

// ---------------------------------------------------------------------------
// In-memory access token
// ---------------------------------------------------------------------------

let accessToken: string | null = null;

export function getAccessToken(): string | null {
  return accessToken;
}

export function setAccessToken(token: string | null): void {
  accessToken = token;
}

export function clearSession(): void {
  accessToken = null;
  clearSessionMarker();
}

/** Remove tokens left in Web Storage by older builds. */
export function purgeLegacyTokens(): void {
  if (typeof window === "undefined") return;
  for (const key of LEGACY_STORAGE_KEYS) {
    try {
      window.localStorage.removeItem(key);
      window.sessionStorage.removeItem(key);
    } catch {
      // Storage can be unavailable (privacy mode); nothing to clean then.
    }
  }
}

// ---------------------------------------------------------------------------
// Session-expired notifications (consumed by AuthProvider)
// ---------------------------------------------------------------------------

type Listener = () => void;
const expiredListeners = new Set<Listener>();

export function onSessionExpired(listener: Listener): () => void {
  expiredListeners.add(listener);
  return () => {
    expiredListeners.delete(listener);
  };
}

function emitSessionExpired(): void {
  for (const listener of Array.from(expiredListeners)) {
    try {
      listener();
    } catch {
      // A faulty listener must not break the request pipeline.
    }
  }
}

// ---------------------------------------------------------------------------
// Refresh
// ---------------------------------------------------------------------------

export interface TokenResponse {
  access_token: string;
  refresh_token?: string | null;
  token_type: string;
  expires_in: number;
}

export type RefreshResult =
  | { status: "ok"; accessToken: string }
  | { status: "unauthenticated" }
  | { status: "error"; error: ApiError };

function authHeaders(extra?: HeadersInit): Headers {
  const headers = new Headers(extra);
  headers.set("Content-Type", "application/json");
  headers.set(AUTH_TRANSPORT_HEADER, AUTH_TRANSPORT_VALUE);
  return headers;
}

async function performRefresh(): Promise<RefreshResult> {
  let response: Response;
  try {
    response = await fetch(`${API_URL}/auth/refresh`, {
      method: "POST",
      headers: authHeaders(),
      body: "{}",
      credentials: "same-origin",
      cache: "no-store",
    });
  } catch (cause) {
    return { status: "error", error: networkError(cause) };
  }

  if (response.status === 401) {
    clearSession();
    return { status: "unauthenticated" };
  }
  if (!response.ok) {
    return { status: "error", error: await toApiError(response) };
  }
  try {
    const data = (await response.json()) as TokenResponse;
    if (!data.access_token) throw new Error("missing access_token");
    accessToken = data.access_token;
    setSessionMarker();
    return { status: "ok", accessToken: data.access_token };
  } catch (cause) {
    return {
      status: "error",
      error: new ApiError("Unexpected response from the server.", {
        status: 502,
        details: cause instanceof Error ? cause.message : undefined,
      }),
    };
  }
}

function getLockManager(): LockManager | null {
  if (typeof navigator === "undefined") return null;
  const locks = (navigator as Navigator & { locks?: LockManager }).locks;
  return locks && typeof locks.request === "function" ? locks : null;
}

let inflightRefresh: Promise<RefreshResult> | null = null;

/**
 * Obtain a fresh access token using the refresh cookie.
 *
 * `staleToken` is the token that just failed. If, after waiting for the
 * cross-tab lock, this tab already holds a different token (another caller
 * refreshed meanwhile), that token is reused instead of rotating again.
 */
export function refreshAccessToken(
  staleToken: string | null = null,
): Promise<RefreshResult> {
  if (inflightRefresh) return inflightRefresh;

  const run = async (): Promise<RefreshResult> => {
    if (accessToken && accessToken !== staleToken) {
      return { status: "ok", accessToken };
    }
    return performRefresh();
  };

  const locks = getLockManager();
  const promise: Promise<RefreshResult> = locks
    ? (locks.request(REFRESH_LOCK_NAME, { mode: "exclusive" }, run) as Promise<RefreshResult>)
    : run();

  inflightRefresh = promise.finally(() => {
    inflightRefresh = null;
  });
  return inflightRefresh;
}

/** Test hook: reset module state between unit tests. */
export function __resetAuthStateForTests(): void {
  accessToken = null;
  inflightRefresh = null;
  expiredListeners.clear();
}

// ---------------------------------------------------------------------------
// Request helper
// ---------------------------------------------------------------------------

export interface ApiOptions extends Omit<RequestInit, "body"> {
  body?: unknown;
  /** Attach the bearer token (default true). */
  auth?: boolean;
  /** Do not attempt a refresh on 401 (auth endpoints). */
  skipRefresh?: boolean;
}

export async function toApiError(response: Response): Promise<ApiError> {
  let payload: Record<string, unknown> | null = null;
  try {
    payload = (await response.json()) as Record<string, unknown>;
  } catch {
    payload = null;
  }
  let detail: string | null = null;
  if (typeof payload?.detail === "string") {
    detail = payload.detail;
  } else if (Array.isArray(payload?.detail)) {
    // FastAPI validation errors: [{loc, msg}, ...]
    detail = (payload.detail as Array<{ msg?: unknown }>)
      .map((item) => (typeof item?.msg === "string" ? item.msg : null))
      .filter(Boolean)
      .join("; ");
  }
  const title =
    typeof payload?.title === "string" ? payload.title : "Request failed";
  const message =
    detail ||
    (title !== "Request failed" ? title : null) ||
    response.statusText ||
    "Request failed";
  return new ApiError(message, {
    status: response.status,
    title,
    type: typeof payload?.type === "string" ? payload.type : "about:blank",
    requestId:
      typeof payload?.request_id === "string"
        ? payload.request_id
        : (response.headers.get("x-request-id") ?? undefined),
    details: payload?.errors,
  });
}

export async function api<T>(
  path: string,
  options: ApiOptions = {},
): Promise<T> {
  const {
    auth = true,
    skipRefresh = false,
    body,
    headers,
    ...rest
  } = options;

  const request = async (token: string | null): Promise<Response> => {
    const mergedHeaders = new Headers(headers);
    const isFormData =
      typeof FormData !== "undefined" && body instanceof FormData;
    if (body !== undefined && !isFormData) {
      mergedHeaders.set("Content-Type", "application/json");
    }
    if (auth && token) {
      mergedHeaders.set("Authorization", `Bearer ${token}`);
    }
    try {
      return await fetch(`${API_URL}${path}`, {
        credentials: "same-origin",
        ...rest,
        headers: mergedHeaders,
        body:
          body === undefined
            ? undefined
            : isFormData
              ? (body as FormData)
              : JSON.stringify(body),
      });
    } catch (cause) {
      throw networkError(cause);
    }
  };

  const tokenUsed = auth ? accessToken : null;
  let response = await request(tokenUsed);

  if (response.status === 401 && auth && !skipRefresh) {
    const result = await refreshAccessToken(tokenUsed);
    if (result.status === "ok") {
      response = await request(result.accessToken);
      if (response.status === 401) {
        // A brand-new token was rejected: the account is gone or disabled.
        clearSession();
        emitSessionExpired();
      }
    } else if (result.status === "unauthenticated") {
      emitSessionExpired();
    } else {
      throw result.error;
    }
  }

  if (!response.ok) {
    throw await toApiError(response);
  }
  if (response.status === 204) {
    return undefined as T;
  }
  return (await response.json()) as T;
}

/** Headers for the auth endpoints so the API uses the refresh cookie. */
export function cookieTransportHeaders(): HeadersInit {
  return { [AUTH_TRANSPORT_HEADER]: AUTH_TRANSPORT_VALUE };
}

export { API_URL };
