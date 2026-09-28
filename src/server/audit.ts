import "server-only";

import { db } from "@/server/db";
import { log } from "@/lib/log";

/**
 * Audit trail for important actions. Never logs PII or full request payloads —
 * the `metadata` field holds safe, classed information only.
 * Best-effort: audit failures must never break the business flow.
 */
export interface AuditInput {
  action: string;
  organizationId?: string | null;
  businessId?: string | null;
  userId?: string | null;
  quotationId?: string | null;
  invoiceId?: string | null;
  metadata?: Record<string, string | number | boolean | null> | null;
  ip?: string | null;
}

// Actions that must be visible in Railway logs even when the DB write fails.
const AUTH_LOG_WARN = new Set([
  "auth.signin_failed",
  "auth.signin_blocked",
  "auth.reset_blocked",
  "auth.challenge_failed",
  "auth.complexity_blocked",
  "auth.guard_blocked",
  "ai.guard_blocked",
]);

// ---------------------------------------------------------------------------
// Buffered writes (perf plan Phase 5)
// ---------------------------------------------------------------------------
// Security-relevant actions (auth.*, ai.guard_blocked) are written
// synchronously so the audit row exists the moment the request finishes.
// Everything else is buffered and flushed as createMany batches — a page of
// app actions (quotation.create, client.update, …) becomes 1 insert instead
// of N. Flush on: 50 rows, 250 ms, SIGTERM/SIGINT. Loss window on crash is
// bounded by those same limits; audit is best-effort by contract.
const FLUSH_BATCH_SIZE = 50;
const FLUSH_INTERVAL_MS = 250;

const buffer: AuditInput[] = [];
let flushTimer: ReturnType<typeof setTimeout> | null = null;

function isSynchronousAction(action: string): boolean {
  return action.startsWith("auth.") || action === "ai.guard_blocked";
}

async function insertOne(input: AuditInput): Promise<void> {
  let orgId = input.organizationId ?? null;
  if (!orgId && input.businessId) {
    const biz = await db.business.findUnique({ where: { id: input.businessId }, select: { organizationId: true } });
    orgId = biz?.organizationId ?? null;
  }
  await db.auditEvent.create({
    data: {
      action: input.action,
      organizationId: orgId,
      businessId: input.businessId ?? null,
      userId: input.userId ?? null,
      quotationId: input.quotationId ?? null,
      invoiceId: input.invoiceId ?? null,
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
      ip: input.ip ?? null,
    },
  });
}

/** Drain the buffer into createMany batches. Safe to call concurrently — each
 *  call splices its own disjoint slice off the buffer. */
export async function flushAudits(): Promise<void> {
  if (buffer.length === 0) return;
  const batch = buffer.splice(0, buffer.length);
  try {
    // Resolve missing organizationIds in one query (deduped across the batch).
    const businessIds = [
      ...new Set(batch.filter((i) => !i.organizationId && i.businessId).map((i) => i.businessId as string)),
    ];
    let orgByBiz = new Map<string, string | null>();
    if (businessIds.length > 0) {
      const rows = await db.business.findMany({
        where: { id: { in: businessIds } },
        select: { id: true, organizationId: true },
      });
      orgByBiz = new Map(rows.map((r) => [r.id, r.organizationId]));
    }
    const data = batch.map((input) => ({
      action: input.action,
      organizationId:
        input.organizationId ?? (input.businessId ? orgByBiz.get(input.businessId) ?? null : null),
      businessId: input.businessId ?? null,
      userId: input.userId ?? null,
      quotationId: input.quotationId ?? null,
      invoiceId: input.invoiceId ?? null,
      metadataJson: input.metadata ? JSON.stringify(input.metadata) : null,
      ip: input.ip ?? null,
    }));
    for (let i = 0; i < data.length; i += FLUSH_BATCH_SIZE) {
      await db.auditEvent.createMany({ data: data.slice(i, i + FLUSH_BATCH_SIZE) });
    }
  } catch (e) {
    log("warn", "audit.flush_failed", {
      count: batch.length,
      error: e instanceof Error ? e.message : String(e),
    });
  }
}

function scheduleFlush(): void {
  if (flushTimer) return;
  flushTimer = setTimeout(() => {
    flushTimer = null;
    void flushAudits();
  }, FLUSH_INTERVAL_MS);
  // Don't keep the process alive just for a pending audit flush.
  flushTimer.unref?.();
}

function ensureShutdownHooks(): void {
  const g = globalThis as { __auditFlushHooked?: boolean };
  if (g.__auditFlushHooked) return;
  g.__auditFlushHooked = true;
  const drain = () => {
    void flushAudits();
  };
  process.once("SIGTERM", drain);
  process.once("SIGINT", drain);
}

export async function writeAudit(input: AuditInput): Promise<void> {
  try {
    // Mirror security-relevant actions to structured logs (Railway/GlitchTip
    // ingest console) — the audit row alone is invisible when the DB is down.
    if (input.action.startsWith("auth.") || input.action === "ai.guard_blocked") {
      log(AUTH_LOG_WARN.has(input.action) ? "warn" : "info", input.action, {
        ip: input.ip ?? null,
        userId: input.userId ?? null,
        businessId: input.businessId ?? null,
        metadata: input.metadata ?? null,
      });
    }

    if (isSynchronousAction(input.action)) {
      await insertOne(input);
      return;
    }

    buffer.push(input);
    if (buffer.length >= FLUSH_BATCH_SIZE) {
      if (flushTimer) {
        clearTimeout(flushTimer);
        flushTimer = null;
      }
      await flushAudits();
    } else {
      ensureShutdownHooks();
      scheduleFlush();
    }
  } catch (e) {
    log("warn", "audit.write_failed", { action: input.action, error: e instanceof Error ? e.message : String(e) });
  }
}
