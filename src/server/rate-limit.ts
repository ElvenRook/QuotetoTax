import "server-only";

import { NextRequest, NextResponse } from "next/server";

interface WindowEntry {
  count: number;
  resetAt: number;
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
 */
function rateLimit(bucketKey: string, opts: { limit: number; windowMs: number }): boolean {
  const now = Date.now();
  sweep(now);

  const entry = buckets.get(bucketKey);
  if (!entry || entry.resetAt <= now) {
    buckets.set(bucketKey, { count: 1, resetAt: now + opts.windowMs });
    return true;
  }
  entry.count += 1;
  return entry.count <= opts.limit;
}

export function rateLimitHeaders(bucketKey: string, opts: { limit: number; windowMs: number }): NextResponse | null {
  if (rateLimit(bucketKey, opts)) return null;
  const entry = buckets.get(bucketKey);
  const retryAfter = entry ? Math.max(1, Math.ceil((entry.resetAt - Date.now()) / 1000)) : 60;
  return NextResponse.json(
    { ok: false, error: "Too many requests. Please try again shortly." },
    { status: 429, headers: { "Retry-After": String(retryAfter) } },
  );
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
