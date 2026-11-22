import "server-only";

import { NextRequest, NextResponse } from "next/server";
import { writeAudit } from "@/server/audit";

interface WindowEntry {
  count: number;
  resetAt: number;
  /** Dedup flag — one security audit event per fixed window per bucket. */
  logged: boolean;
}

const buckets = new Map<string, WindowEntry>();

function sweep(now: number) {
  if (buckets.size < 1000) return;
  for (const [key, entry] of buckets) {
    if (entry.resetAt <= now) buckets.delete(key);
  }
}

/**
 * Fixed-window in-memory rate limiter, keyed by a bucket key (e.g. "ip:route").
 * Returns true when the request is allowed; otherwise the caller should return
 * a 429. In-memory only — sufficient for a single-instance deployment.
 *
 * Every rejection is recorded as a best-effort audit event
 * (`security.rate_limited`) — once per fixed window per bucket — so a rate-limit
 * decision survives redeploys (in-memory state does not) and can be surfaced via
 * /api/security for incident response (SOC 2 CC7.1 / CC7.2).
 */
function rateLimit(bucketKey: string, opts: { limit: number; windowMs: number }, ctx?: { ip?: string | null }): boolean {
  const now = Date.now();
  sweep(now);

  const entry = buckets.get(bucketKey);
  if (!entry || entry.resetAt <= now) {
    buckets.set(bucketKey, { count: 1, resetAt: now + opts.windowMs, logged: false });
    return true;
  }
  entry.count += 1;
  const allowed = entry.count <= opts.limit;
  if (!allowed && !entry.logged) {
    // First rejection of the window only — deduped so a burst cannot cause
    // audit write-amplification. The 429 response itself is unaffected.
    entry.logged = true;
    void writeAudit({
      action: "security.rate_limited",
      ip: ctx?.ip ?? null,
      metadata: { bucket: bucketKey, limit: opts.limit, windowMs: opts.windowMs },
    });
  }
  return allowed;
}

export function rateLimitHeaders(bucketKey: string, opts: { limit: number; windowMs: number }, ctx?: { ip?: string | null }): NextResponse | null {
  if (rateLimit(bucketKey, opts, ctx)) return null;
  const entry = buckets.get(bucketKey);
  const retryAfter = entry ? Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000)) : 60;
  return NextResponse.json(
    { ok: false, error: "Too many requests. Please try again shortly." },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
}

/**
 * Aggregate-only stats over the in-memory limiter state (no bucket keys exposed).
 * Used by GET /api/security. Returns nothing meaningful without an instance
 * holding the buckets, but is cheap and side-effect free.
 */
export function rateLimitStats(): { activeBuckets: number } {
  return { activeBuckets: buckets.size };
}

/**
 * Extract the client IP from the request. Uses the rightmost `x-forwarded-for`
 * entry (added by the nearest trusted proxy) rather than the leftmost (which
 * is client-controlled and spoofable). Falls back to `x-real-ip`, then `null`.
 */
export function getClientIp(req: NextRequest): string | null {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) {
    const ips = fwd.split(",").map((s) => s.trim()).filter(Boolean);
    if (ips.length > 0) return ips[ips.length - 1];
  }
  return req.headers.get("x-real-ip") ?? null;
}
