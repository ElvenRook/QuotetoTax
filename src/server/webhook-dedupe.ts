import "server-only";

import { db } from "@/server/db";

// ---------------------------------------------------------------------------
// Inbound webhook replay protection — durable (Postgres) event-id dedup.
//
// Replaces the former in-memory Map (restart wiped the replay window; every
// instance had its own copy). The claim row is inserted BEFORE processing and
// released on failure, so a provider retry after a transient error reprocesses
// the event (WH-01 semantics preserved).
// ---------------------------------------------------------------------------

export type WebhookEventSource = "stripe" | "resend" | "email";

const EVENT_TTL_MS = 30 * 24 * 60 * 60 * 1000; // 30 days — provider event ids are globally unique
const PRUNE_INTERVAL_MS = 60 * 60 * 1000; // opportunistic prune, at most once/hour/process
let lastPruneAt = 0;

function rowId(source: WebhookEventSource, eventId: string): string {
  return `${source}:${eventId}`;
}

/**
 * Claim an event id for a source before running side effects.
 * Returns false when the id was already claimed (duplicate / replay).
 */
export async function claimEvent(source: WebhookEventSource, eventId: string): Promise<boolean> {
  await pruneExpired();
  try {
    await db.processedWebhookEvent.create({
      data: {
        id: rowId(source, eventId),
        source,
        expiresAt: new Date(Date.now() + EVENT_TTL_MS),
      },
    });
    return true;
  } catch (e) {
    // Duck-typed like api-utils handleApiError (mockable in tests).
    if ((e as { code?: string }).code === "P2002") return false;
    throw e;
  }
}

/**
 * Give a claimed event id back so the provider's retry can reprocess it.
 * Best-effort — the row may already be gone.
 */
export async function releaseEvent(source: WebhookEventSource, eventId: string): Promise<void> {
  try {
    await db.processedWebhookEvent.delete({ where: { id: rowId(source, eventId) } });
  } catch {
    // P2025 (already deleted) or transient — a stale claim only delays a
    // retry by the TTL; never mask the original processing error.
  }
}

/** Delete expired claim rows; throttled to once per hour per process. */
async function pruneExpired(): Promise<void> {
  const now = Date.now();
  if (now - lastPruneAt < PRUNE_INTERVAL_MS) return;
  lastPruneAt = now;
  try {
    await db.processedWebhookEvent.deleteMany({ where: { expiresAt: { lt: new Date(now) } } });
  } catch {
    // Cleanup is best-effort — never block webhook processing on it.
  }
}
