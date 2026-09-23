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
  } catch (e) {
    log("warn", "audit.write_failed", { action: input.action, error: e instanceof Error ? e.message : String(e) });
  }
}