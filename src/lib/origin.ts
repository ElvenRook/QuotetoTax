/**
 * Cross-origin write protection for the proxy (audit BS-02).
 *
 * Pure and Edge-safe — no Next.js or Node imports — so it can be unit tested
 * directly and shared without pulling in anything server-only. Mirrors the
 * `buildCsp` pattern in `src/lib/csp.ts`.
 */

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

/** True for state-changing HTTP methods that must pass the origin check. */
export function isWriteMethod(method: string): boolean {
  return WRITE_METHODS.has(method.toUpperCase());
}

/**
 * Decides whether a state-changing request may proceed (BS-02).
 *
 * - No `Origin` header → allowed: server-to-server clients never send one
 *   (Stripe webhooks, `/api/cron/sweep`, API-key consumers, curl).
 * - `Origin: null` → rejected: sandboxed iframes / `data:` documents have no
 *   legitimate caller in this app.
 * - `Origin` equal to the request's own origin, or listed in `allowedOrigins`
 *   (the canonical `APP_URL`) → allowed.
 * - Anything else → rejected. A browser always attaches `Origin` on
 *   cross-origin writes, so this is exactly the CSRF class. Reads (GET/HEAD/
 *   OPTIONS) never reach this check — `SameSite=lax` plus the absence of any
 *   CORS grant already cover them.
 */
export function isTrustedWriteOrigin(
  origin: string | null,
  requestOrigin: string,
  allowedOrigins: readonly string[] = [],
): boolean {
  const value = origin?.trim() ?? "";
  if (!value) return true;
  if (value === "null") return false;
  if (requestOrigin && value === requestOrigin) return true;
  return allowedOrigins.includes(value);
}
