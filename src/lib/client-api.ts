/**
 * Client-side API helper. Wraps fetch against the server's uniform
 * `{ ok: true, data }` / `{ ok: false, error, details }` envelope:
 * - success → returns `data` (typed)
 * - server error → throws ClientApiError with the server's message/status
 * - network failure / non-JSON body → throws ClientApiError with status 0
 *
 * Callers keep the existing try/catch + inline error-banner shape; only the
 * fetch mechanics are centralised here.
 */

export const NETWORK_ERROR_MESSAGE = "Could not reach the server. Check your connection.";

export class ClientApiError extends Error {
  /** HTTP status, or 0 when the request never reached the server. */
  status: number;
  /** Per-field validation map from the server, when present. */
  details?: unknown;
  /** Correlation id echoed by the server (x-request-id). */
  requestId?: string;

  constructor(message: string, status = 0, details?: unknown, requestId?: string) {
    super(message);
    this.name = "ClientApiError";
    this.status = status;
    this.details = details;
    this.requestId = requestId;
  }
}

type ApiEnvelope<T> = { ok: true; data: T } | { ok: false; error: string; details?: unknown };

/**
 * Fetch + envelope handling. Pass an object as `body` to send JSON.
 * Returns the unwrapped `data` from the response envelope.
 */
export async function clientApi<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, init);
  } catch {
    throw new ClientApiError(NETWORK_ERROR_MESSAGE, 0);
  }

  const requestId = res.headers?.get("x-request-id") ?? undefined;

  let body: ApiEnvelope<T> | null = null;
  try {
    body = (await res.json()) as ApiEnvelope<T>;
  } catch {
    body = null;
  }

  if (!res.ok) {
    const message = body && "error" in body && body.error ? body.error : `Request failed (${res.status})`;
    const details = body && "details" in body ? body.details : undefined;
    throw new ClientApiError(message, res.status, details, requestId);
  }

  if (body && "ok" in body && body.ok) {
    return body.data;
  }

  // 2xx but not the expected envelope (e.g. empty body) — treat as a network-level failure.
  throw new ClientApiError(NETWORK_ERROR_MESSAGE, res.status, undefined, requestId);
}

/**
 * Uniform fallback for error displays: prefers an Error's message, else the
 * caller's fallback string.
 */
export function errorMessage(e: unknown, fallback: string): string {
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}