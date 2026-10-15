/**
 * PWA offline rules shared between the service worker (public/sw.js — vanilla,
 * no imports) and the app (RegisterSW, unit tests). Keep the mirrored copy in
 * public/sw.js in sync with this file; tests/unit/pwa.test.ts guards the rules.
 *
 * Strategy (roadmap D.3 v1 — read-only cache, no write queue):
 * - Previously visited pages/assets are cached after one online visit (under
 *   the signed-in user's private cache), so hard navigations keep working
 *   offline.
 * - Auth surfaces (/auth, /api/auth, portal) are NEVER cached.
 * - Cache identity is scoped per signed-in user id (posted to the SW in a
 *   SESSION message). Nothing is cached until a valid user id is known — there
 *   is no shared/anon runtime bucket, so one user's pages can never be served
 *   to the next person on a shared machine. Switching users purges the previous
 *   user's runtime cache.
 * - SSE streams (/api/events) are never intercepted or cached.
 */

export const PWA_CACHE_PREFIX = "qtt-";
export const PWA_SHELL_CACHE = "qtt-shell-v1";
export const PWA_OFFLINE_URL = "/offline";

export const PWA_PRECACHE_URLS = [
  PWA_OFFLINE_URL,
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  "/icons/icon-maskable-512.png",
] as const;

/**
 * Per-user runtime cache name, or null when the id is missing/invalid (signed
 * out, or no SESSION received yet). null means "do not cache pages" — there is
 * deliberately no shared anon runtime cache.
 */
export function runtimeCacheName(userId: string | null | undefined): string | null {
  if (!userId || !/^[\w-]{1,64}$/.test(userId)) return null;
  return `qtt-runtime-${userId}-v1`;
}

/** Path prefixes that must never be cached (session-bearing surfaces). */
const NEVER_CACHE_PREFIXES = ["/auth", "/api/auth", "/portal", "/offline"];

/**
 * SSE / infinite streams (the realtime `/api/events` sync sends
 * `Accept: text/event-stream` and streams forever) must never be intercepted
 * or cached — cloning and caching an unbounded stream stalls the worker's
 * response pipeline and hangs every other fetch behind it. Mirrored in
 * public/sw.js (accept-header bypass + content-type guard).
 */
export function isEventStream(
  acceptHeader: string | null | undefined,
  contentType: string | null | undefined,
): boolean {
  const accept = (acceptHeader ?? "").toLowerCase();
  const type = (contentType ?? "").toLowerCase();
  return accept.includes("text/event-stream") || type.includes("text/event-stream");
}

/**
 * Whether a same-origin GET response may be stored in the runtime cache.
 * Only successful responses; auth surfaces excluded; event-streams excluded
 * (see {@link isEventStream}); everything else on the origin (pages,
 * RSC-free assets, /_next/static, /api data reads) is fair game — the
 * per-user cache name is the tenant/session boundary.
 */
export function isCacheableResponse(
  method: string,
  url: URL,
  sameOrigin: boolean,
  status: number,
  contentType?: string | null,
): boolean {
  if (method !== "GET" || !sameOrigin || status !== 200) return false;
  if (isEventStream(undefined, contentType)) return false;
  const path = url.pathname;
  return !NEVER_CACHE_PREFIXES.some((p) => path === p || path.startsWith(`${p}/`));
}

/**
 * Cache lookup order for an offline navigation: exact URL from the user's
 * runtime cache, then the shell cache, null if neither has it.
 */
export function cacheLookupOrder(runtimeCache: string, shellCache: string): string[] {
  return [runtimeCache, shellCache];
}
