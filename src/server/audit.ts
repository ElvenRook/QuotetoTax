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
  businessId?: string | null;
  userId?: string | null;
  quotationId?: string | null;
  invoiceId?: string | null;
  metadata?: Record<string, string | number | boolean | null> | null;
  ip?: string | null;
}

export async function writeAudit(input: AuditInput): Promise<void> {
  try {
    await db.auditEvent.create({
      data: {
        action: input.action,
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