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

export async function writeAudit(input: AuditInput): Promise<void> {
  try {
    let orgId = input.organizationId ?? null;
    if (!orgId && input.businessId) {
      const biz = await db.business.findUnique({ where: { id: input.businessId }, select: { organizationId: true } });
      orgId = biz?.organizationId ?? null;
    }
    if (!orgId) return; // Skip audit if no valid organization ID — don't break business flow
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