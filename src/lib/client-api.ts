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

import { captureClientError } from "@/lib/client-error-monitor";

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
 * Client-side error logger. Centralises where failed API calls are reported —
 * always to the console, plus Sentry/GlitchTip when a DSN is configured (see
 * `@/lib/client-error-monitor`). Never throws.
 */
export function logClientError(error: unknown, context: { url: string; method?: string; status?: number; requestId?: string }) {
  try {
    captureClientError(error, context);
  } catch {
    // Logging must never take the app down.
  }
}

/**
 * Fetch + envelope handling. Pass an object as `body` to send JSON.
 * Returns the unwrapped `data` from the response envelope.
 */
export async function clientApi<T>(url: string, init?: RequestInit): Promise<T> {
  // BS-02 hardening: JSON string bodies default to application/json so the
  // request carries the same Content-Type a browser would attach for a
  // cross-origin-safe fetch. FormData/multipart bodies and callers that set
  // their own Content-Type are left untouched.
  let headers: Headers | null = init?.headers ? new Headers(init.headers) : null;
  if (typeof init?.body === "string" && !headers?.has("content-type")) {
    headers ??= new Headers();
    headers.set("content-type", "application/json");
  }
  const opts: RequestInit = { cache: "no-store", ...init };
  if (headers) opts.headers = headers;

  let res: Response;
  try {
    res = await fetch(url, opts);
  } catch (e) {
    // Don't log or wrap abort errors — useAsyncData handles them silently.
    if (e instanceof DOMException && e.name === "AbortError") throw e;
    const err = new ClientApiError(NETWORK_ERROR_MESSAGE, 0);
    logClientError(err, { url, method: init?.method });
    throw err;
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
    const err = new ClientApiError(message, res.status, details, requestId);
    logClientError(err, { url, method: init?.method, status: res.status, requestId });
    throw err;
  }

  if (body && "ok" in body && body.ok) {
    return body.data;
  }

  // 2xx but not the expected envelope (e.g. empty body) — treat as a network-level failure.
  const err = new ClientApiError(NETWORK_ERROR_MESSAGE, res.status, undefined, requestId);
  logClientError(err, { url, method: init?.method, status: res.status, requestId });
  throw err;
}

/**
 * Uniform fallback for error displays: prefers an Error's message, else the
 * caller's fallback string.
 */
export function errorMessage(e: unknown, fallback: string): string {
  if (e instanceof Error && e.message) return e.message;
  return fallback;
}

/**
 * Extract per-field validation messages from a ClientApiError's `details`
 * (the server sends zod's `flatten().fieldErrors`). Returns null when the
 * error carries no usable field map so callers can fall back to the banner.
 */
export type FieldErrors = Record<string, string[]>;

export function fieldErrors(e: unknown): FieldErrors | null {
  if (!(e instanceof ClientApiError)) return null;
  if (!e.details || typeof e.details !== "object" || Array.isArray(e.details)) return null;
  const out: FieldErrors = {};
  for (const [key, value] of Object.entries(e.details as Record<string, unknown>)) {
    if (typeof value === "string") out[key] = [value];
    else if (Array.isArray(value)) out[key] = value.map((v) => String(v));
  }
  return Object.keys(out).length > 0 ? out : null;
}