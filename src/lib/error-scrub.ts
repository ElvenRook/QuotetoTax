/**
 * Scrub sensitive query strings from URLs before events leave the process via
 * Sentry/GlitchTip (audit S-06). Reset, verification and magic-link tokens all
 * travel as `?token=…` query params — strip the query entirely rather than
 * maintaining a fragile allow/deny list of parameter names.
 *
 * Shared by the client SDK init (`src/lib/client-error-monitor.ts`) and the
 * server SDK init (`src/server/error-reporting.ts`). Pure and dependency-free
 * so it stays trivially unit-testable.
 */

type AnyRecord = Record<string, unknown>;

/** True for short string values that look like URLs or app paths. */
function isUrlish(v: unknown): v is string {
  return typeof v === "string" && v.length < 2048 && (v.startsWith("/") || v.includes("://"));
}

/** Remove `?query` (and `#fragment` after it) from a URL/path string. */
export function stripUrlQuery(url: string): string {
  const q = url.indexOf("?");
  if (q !== -1) return url.slice(0, q);
  return url;
}

/**
 * Scrub token-bearing URLs from the standard places a Sentry event carries
 * them: `request.url`, `transaction`, `extra.url`, and breadcrumb `data.url`.
 * Mutates and returns the same event object.
 */
export function scrubErrorEvent<T extends object>(event: T): T {
  const e = event as AnyRecord;

  const req = e.request as AnyRecord | undefined;
  if (req && isUrlish(req.url)) req.url = stripUrlQuery(req.url);

  // Sentry transactions are often "GET /path?query" — method prefix means the
  // isUrlish "/" heuristic would miss them, so scrub any short string here.
  if (typeof e.transaction === "string" && e.transaction.length < 512) {
    e.transaction = stripUrlQuery(e.transaction);
  }

  const extra = e.extra as AnyRecord | undefined;
  if (extra && isUrlish(extra.url)) extra.url = stripUrlQuery(extra.url);

  const breadcrumbs = e.breadcrumbs;
  if (Array.isArray(breadcrumbs)) {
    for (const crumb of breadcrumbs) {
      if (!crumb || typeof crumb !== "object") continue;
      const data = (crumb as AnyRecord).data as AnyRecord | undefined;
      if (data && isUrlish(data.url)) data.url = stripUrlQuery(data.url);
    }
  }

  return event;
}
