// Server-only helpers for fetching from the API inside server components.
// Uses API_PROXY_TARGET directly (no browser rewrite) and fails soft.

const DEFAULT_TIMEOUT_MS = 2500;

function apiBase(): string {
  const target = (process.env.API_PROXY_TARGET ?? "http://127.0.0.1:8000").replace(
    /\/+$/,
    "",
  );
  return `${target}/api/v1`;
}

export type ServerFetchResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number };

/** status 0 = network error / timeout. Never throws. */
export async function serverFetch<T>(
  path: string,
  init: { revalidate?: number; timeoutMs?: number } = {},
): Promise<ServerFetchResult<T>> {
  try {
    const response = await fetch(`${apiBase()}${path}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(init.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      ...(init.revalidate !== undefined
        ? { next: { revalidate: init.revalidate } }
        : { cache: "no-store" as const }),
    });
    if (!response.ok) return { ok: false, status: response.status };
    return { ok: true, data: (await response.json()) as T };
  } catch {
    return { ok: false, status: 0 };
  }
}
