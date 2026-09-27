import "server-only";

/**
 * In-process TTL cache for dashboard/metrics reads (perf plan Phase 3).
 *
 * pg_stat_statements showed the dashboard route re-running 16 queries on
 * every poll. Reads are now served from memory for a short window — the
 * plan approved 30s staleness for counts/sums. Single-instance only: Next.js
 * runs one Node process per deploy, so a Map is sufficient; revisit if the
 * app ever scales to multiple replicas (then use Redis/KV).
 *
 * Mutation-time invalidation is intentionally not wired everywhere — the TTL
 * bounds staleness by design. Use `invalidateDash(businessId)` at hot write
 * sites if faster freshness becomes necessary.
 */

type Entry = { value: unknown; ts: number };

const store = new Map<string, Entry>();
const MAX_ENTRIES = 5000;

/** Return the cached value for `key` if younger than `ttlMs`, else run `fn` and cache it. */
export async function cached<T>(key: string, ttlMs: number, fn: () => Promise<T>): Promise<T> {
  const now = Date.now();
  const hit = store.get(key);
  if (hit && now - hit.ts < ttlMs) return hit.value as T;
  const value = await fn();
  // Coarse bound: the dashboard key space is small (business/user pairs).
  if (store.size >= MAX_ENTRIES) store.clear();
  store.set(key, { value, ts: now });
  return value;
}

/** Drop all cached entries whose key starts with `prefix`. */
export function invalidatePrefix(prefix: string): void {
  for (const key of store.keys()) {
    if (key.startsWith(prefix)) store.delete(key);
  }
}

export const DASHBOARD_TTL_MS = 30_000;

export function dashKey(businessId: string): string {
  return `dash:${businessId}`;
}

export function userMetricsKey(businessId: string, userId: string): string {
  return `um:${businessId}:${userId}`;
}

/** Invalidate dashboard + all user-metric caches for a business. */
export function invalidateDash(businessId: string): void {
  invalidatePrefix(`dash:${businessId}`);
  invalidatePrefix(`um:${businessId}:`);
}
