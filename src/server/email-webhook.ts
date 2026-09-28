import "server-only";

import { timingSafeEqual } from "crypto";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { env } from "@/lib/env";

/**
 * Apply a delivery-status update pushed from a provider webhook.
 * Only mutates when the status is a forward transition and the secret matches.
 * BOUNCED/FAILED are terminal; DELIVERED/OPENED never regress an already-OPENED
 * record. Duplicate or backward webhooks no-op (idempotent) instead of erroring,
 * so provider retries don't loop.
 *
 * `secret` is the shared-secret gate for the generic /api/email/webhook path
 * (checked here before any DB read). Omit it when the caller already
 * authenticated the request at the route level — the Resend route verifies the
 * Svix signature (or legacy Bearer/Basic) before calling in.
 *
 * Returns a redacted projection ({ id, status }) plus tenancy ids for the
 * caller's audit write — never the recipient/subject/body of another tenant's
 * email.
 */
export async function handleEmailWebhook(input: { secret?: string; messageId: string; status: string; error?: string | null; provider?: string }): Promise<{ id: string; status: string; updated: boolean; businessId: string; organizationId: string }> {
  if (input.secret !== undefined) {
    if (!env.webhookSecret) throw new ApiError("Unauthorized", 401);
    if (!secretsEqual(input.secret, env.webhookSecret)) throw new ApiError("Unauthorized", 401);
  }

  // Provider discriminator: SMTP message IDs are not globally unique, so match
  // within the provider the webhook was signed for (defaults to smtp — the
  // only provider before multi-provider support, and the current records).
  const provider = input.provider || "smtp";
  const record = await db.emailRecord.findFirst({
    where: { providerMessageId: input.messageId, provider },
  });
  if (!record) throw new ApiError("Email record not found", 404);

  const status = input.status.toUpperCase();
  const allowed = ["DELIVERED", "OPENED", "BOUNCED", "FAILED"] as const;
  if (!(allowed as readonly string[]).includes(status)) throw new ApiError("Unsupported status", 400);

  const current = record.status;
  const terminal = current === "BOUNCED" || current === "FAILED";
  if (terminal) return { id: record.id, status: record.status, updated: false, businessId: record.businessId, organizationId: record.organizationId }; // terminal states are final — never regress
  if (status === "OPENED" && current === "OPENED") return { id: record.id, status: record.status, updated: false, businessId: record.businessId, organizationId: record.organizationId }; // already opened
  if (status === "DELIVERED" && (current === "OPENED" || current === "DELIVERED")) return { id: record.id, status: record.status, updated: false, businessId: record.businessId, organizationId: record.organizationId };

  const data: { status: "DELIVERED" | "OPENED" | "BOUNCED" | "FAILED"; deliveredAt?: Date; openedAt?: Date; error?: string } = { status: status as "DELIVERED" | "OPENED" | "BOUNCED" | "FAILED" };
  if (status === "DELIVERED") data.deliveredAt = new Date();
  if (status === "OPENED") data.openedAt = new Date();
  if ((status === "BOUNCED" || status === "FAILED") && input.error) data.error = input.error.slice(0, 500);

  const updated = await db.emailRecord.update({ where: { id: record.id }, data });
  return { id: updated.id, status: updated.status, updated: true, businessId: record.businessId, organizationId: record.organizationId };
}

/** Constant-time comparison for shared secrets. */
export function secretsEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    // Compare against a dummy buffer of the same length to keep timing constant
    timingSafeEqual(bufA, Buffer.alloc(bufA.length));
    return false;
  }
  return timingSafeEqual(bufA, bufB);
}
