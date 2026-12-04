import "server-only";

import { randomBytes } from "crypto";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import type { Prisma, ShareDocumentType } from "@prisma/client";

/** How long a share link stays live before it 404s (client re-quote/dispute
 *  window; the sender just generates a fresh link if needed). */
export const SHARE_LINK_TTL_DAYS = 30;

function newToken(): string {
  return randomBytes(24).toString("base64url"); // 192 bits — unguessable
}

export interface CreateShareLinkInput {
  quotationId?: string | null;
  invoiceId?: string | null;
  creditNoteId?: string | null;
  /** PM-3 change order: link approves/declines a JobVariation. */
  variationId?: string | null;
  /** Override the default 30-day lifetime (bounded by the caller). */
  ttlDays?: number;
}

/** Clamp a caller-supplied TTL to a sane range so a bad value can never
 *  create an immortal or already-dead capability. */
function normaliseTtlDays(ttlDays: number | undefined): number {
  if (!ttlDays || !Number.isFinite(ttlDays)) return SHARE_LINK_TTL_DAYS;
  return Math.min(365, Math.max(1, Math.floor(ttlDays)));
}

/**
 * Invoice payment links must outlive the payment terms, otherwise a QR on a
 * 30-day invoice dies before it is due. Default to `daysUntilDue + 30`,
 * bounded to 30–180 days.
 */
export function invoicePaymentTtlDays(dueAt: Date | null): number {
  const now = Date.now();
  const dueMs = dueAt ? new Date(dueAt).getTime() : now;
  const daysUntilDue = Number.isFinite(dueMs) ? Math.ceil((dueMs - now) / 86_400_000) : 0;
  return Math.min(180, Math.max(SHARE_LINK_TTL_DAYS, daysUntilDue + SHARE_LINK_TTL_DAYS));
}

/** Create a share link for one document (tenant-scoped). The returned URL is
 *  the capability — it renders a read-only client view + PDF download (or,
 *  for variations, the approval panel). Pass `tx` to create the link inside
 *  an existing transaction (used by variation send so status flip + link land
 *  atomically). */
export async function createShareLink(
  businessId: string,
  opts: CreateShareLinkInput,
  tx?: Prisma.TransactionClient,
) {
  const client = tx ?? db;
  const quotationId = opts.quotationId ?? null;
  const invoiceId = opts.invoiceId ?? null;
  const creditNoteId = opts.creditNoteId ?? null;
  const variationId = opts.variationId ?? null;
  const count = [quotationId, invoiceId, creditNoteId, variationId].filter(Boolean).length;
  if (count !== 1) {
    throw new ApiError("Provide exactly one of quotationId, invoiceId, creditNoteId, or variationId", 400);
  }
  let documentType: ShareDocumentType;
  let resolvedId: string;
  if (quotationId) {
    documentType = "QUOTATION";
    resolvedId = quotationId;
  } else if (variationId) {
    documentType = "VARIATION";
    resolvedId = variationId;
  } else if (creditNoteId) {
    documentType = "CREDIT_NOTE";
    resolvedId = creditNoteId;
  } else {
    documentType = "INVOICE";
    resolvedId = invoiceId!;
  }

  // Validate the document exists and check AI review status
  if (documentType === "QUOTATION") {
    const quote = await client.quotation.findFirst({
      where: { id: resolvedId, businessId },
      select: { id: true, aiWarningsJson: true },
    });
    if (!quote) throw new ApiError("Document not found", 404);
    if (quote.aiWarningsJson) {
      throw new ApiError(
        "This document contains AI-drafted content that has not been reviewed. Review it before sharing.",
        409,
      );
    }
  } else if (documentType === "VARIATION") {
    // PM-3: no AI-drafted content on variations — just tenant scope + existence.
    const variation = await client.jobVariation.findFirst({
      where: { id: resolvedId, businessId },
      select: { id: true },
    });
    if (!variation) throw new ApiError("Document not found", 404);
  } else {
    // INVOICE or CREDIT_NOTE — both stored in Invoice table
    const doc = await client.invoice.findFirst({
      where: { id: resolvedId, businessId },
      select: { id: true, aiWarningsJson: true },
    });
    if (!doc) throw new ApiError("Document not found", 404);
    if (doc.aiWarningsJson) {
      throw new ApiError(
        "This document contains AI-drafted content that has not been reviewed. Review it before sharing.",
        409,
      );
    }
  }

  const token = newToken();
  const expiresAt = new Date(Date.now() + normaliseTtlDays(opts.ttlDays) * 86_400_000);
  const created = await client.shareLink.create({
    data: {
      businessId,
      documentType,
      quotationId: documentType === "QUOTATION" ? resolvedId : null,
      invoiceId: documentType === "INVOICE" ? resolvedId : documentType === "CREDIT_NOTE" ? resolvedId : null,
      variationId: documentType === "VARIATION" ? resolvedId : null,
      token,
      expiresAt,
    },
  });

  return { token: created.token, expiresAt: created.expiresAt, url: `${env.appUrl}/s/${created.token}` };
}

/**
 * Stable capability for paying an invoice. Reuses the newest live invoice
 * share link when it still has a comfortable margin (reminders shouldn't mint
 * a new token every time), otherwise creates a fresh one whose lifetime
 * covers the due date.
 *
 * The link is the same read-only share page used elsewhere — this helper only
 * governs its lifetime and reuse, not what it can do.
 */
export async function getOrCreateInvoiceShareLink(
  businessId: string,
  invoiceId: string,
  opts: { bufferDays?: number; maxTtlDays?: number } = {},
) {
  const invoice = await db.invoice.findFirst({
    where: { id: invoiceId, businessId },
    select: { id: true, dueAt: true, aiWarningsJson: true },
  });
  if (!invoice) throw new ApiError("Document not found", 404);
  if (invoice.aiWarningsJson) {
    throw new ApiError(
      "This document contains AI-drafted content that has not been reviewed. Review it before sharing.",
      409,
    );
  }

  const bufferDays = Math.max(0, Math.floor(opts.bufferDays ?? 7));
  const reuseCutoff = new Date(Date.now() + bufferDays * 86_400_000);
  const existing = await db.shareLink.findFirst({
    where: {
      businessId,
      invoiceId,
      documentType: "INVOICE",
      revokedAt: null,
      expiresAt: { gt: reuseCutoff },
    },
    orderBy: { createdAt: "desc" },
    select: { token: true, expiresAt: true },
  });
  if (existing) {
    return {
      token: existing.token,
      expiresAt: existing.expiresAt,
      url: `${env.appUrl}/s/${existing.token}`,
      reused: true,
    };
  }

  const ttlDays = Math.min(
    Math.max(1, opts.maxTtlDays ?? 365),
    invoicePaymentTtlDays(invoice.dueAt),
  );
  const created = await createShareLink(businessId, { invoiceId, ttlDays });
  return { ...created, reused: false };
}

/** Resolve a token to its live link — 404s for unknown, revoked or expired
 *  links, stamps lastAccessedAt (fire-and-forget) and returns the row. */
export async function getShareLink(token: string) {
  const link = await db.shareLink.findUnique({ where: { token } });
  if (!link || link.revokedAt || link.expiresAt < new Date()) {
    throw new ApiError("This link has expired or is no longer valid.", 404);
  }
  void db.shareLink.update({ where: { id: link.id }, data: { lastAccessedAt: new Date() } }).catch((e) => log("warn", "fire_and_forget.share_link_stamp_failed", { error: e instanceof Error ? e.message : String(e) }));
  return link;
}
