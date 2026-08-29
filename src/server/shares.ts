import { randomBytes } from "crypto";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { env } from "@/lib/env";
import { tenantId } from "@/server/quotations";
import type { ShareDocumentType } from "@prisma/client";

/** How long a share link stays live before it 404s (client re-quote/dispute
 *  window; the sender just generates a fresh link if needed). */
export const SHARE_LINK_TTL_DAYS = 30;

function newToken(): string {
  return randomBytes(24).toString("base64url"); // 192 bits — unguessable
}

export interface CreateShareLinkInput {
  quotationId?: string | null;
  invoiceId?: string | null;
}

/** Create a share link for one document (tenant-scoped). The returned URL is
 *  the capability — it renders a read-only client view + PDF download. */
export async function createShareLink(ownerId: string, opts: CreateShareLinkInput) {
  const businessId = await tenantId(ownerId);
  const quotationId = opts.quotationId ?? null;
  const invoiceId = opts.invoiceId ?? null;
  if (Boolean(quotationId) === Boolean(invoiceId)) {
    throw new ApiError("Provide exactly one of quotationId or invoiceId", 400);
  }
  const documentType: ShareDocumentType = quotationId ? "QUOTATION" : "INVOICE";

  const exists = quotationId
    ? await db.quotation.findFirst({
        where: { id: quotationId, businessId },
        select: { id: true, aiWarningsJson: true },
      })
    : await db.invoice.findFirst({
        where: { id: invoiceId!, businessId },
        select: { id: true, aiWarningsJson: true },
      });
  if (!exists) throw new ApiError("Document not found", 404);
  if (exists.aiWarningsJson) {
    throw new ApiError(
      "This document contains AI-drafted content that has not been reviewed. Review it before sharing.",
      409,
    );
  }

  const token = newToken();
  const expiresAt = new Date(Date.now() + SHARE_LINK_TTL_DAYS * 86_400_000);
  const created = await db.shareLink.create({
    data: { businessId, documentType, quotationId, invoiceId, token, expiresAt },
  });

  return { token: created.token, expiresAt: created.expiresAt, url: `${env.appUrl}/s/${created.token}` };
}

/** Resolve a token to its live link — 404s for unknown, revoked or expired
 *  links, stamps lastAccessedAt (fire-and-forget) and returns the row. */
export async function getShareLink(token: string) {
  const link = await db.shareLink.findUnique({ where: { token } });
  if (!link || link.revokedAt || link.expiresAt < new Date()) {
    throw new ApiError("This link has expired or is no longer valid.", 404);
  }
  void db.shareLink.update({ where: { id: link.id }, data: { lastAccessedAt: new Date() } }).catch(() => {});
  return link;
}

function toNum(v: bigint | number | null | undefined): number | null {
  if (v === null || v === undefined) return null;
  return Number(v);
}

export interface ShareViewDto {
  documentType: ShareDocumentType;
  number: string;
  title: string;
  status: string;
  currency: string;
  issuedAt: string | null;
  validUntil: string | null;
  dueAt: string | null;
  paymentTerms: string | null;
  netSubtotalPence: number | null;
  vatAmountPence: number | null;
  grandTotalPence: number | null;
  outstandingPence: number | null;
  business: { name: string; phone: string | null; email: string | null };
  lineItems: Array<{ description: string; quantity: number; unit: string; totalPence: number | null }>;
  bankAccountName: string | null;
  bankSortCode: string | null;
  bankAccountNumber: string | null;
  bankName: string | null;
}

/** Read-only view of a shared document for the public /s/[token] page. */
export async function getShare(token: string): Promise<ShareViewDto> {
  const link = await getShareLink(token);

  if (link.documentType === "QUOTATION") {
    const quote = await db.quotation.findFirst({
      where: { id: link.quotationId ?? "", businessId: link.businessId },
      select: {
        quoteNumber: true,
        title: true,
        status: true,
        currency: true,
        issuedAt: true,
        validUntil: true,
        paymentTerms: true,
        netSubtotalPence: true,
        vatAmountPence: true,
        grandTotalPence: true,
        business: { select: { name: true, phone: true, email: true, settings: { select: { bankAccountName: true, bankSortCode: true, bankAccountNumber: true, bankName: true } } } },
        lineItems: {
          orderBy: { sortOrder: "asc" },
          select: { description: true, quantity: true, unit: true, totalPence: true },
        },
      },
    });
    if (!quote) throw new ApiError("Document not found", 404);
    const settings = quote.business.settings;
    return {
      documentType: "QUOTATION",
      number: quote.quoteNumber,
      title: quote.title,
      status: quote.status,
      currency: quote.currency,
      issuedAt: quote.issuedAt ? quote.issuedAt.toISOString() : null,
      validUntil: quote.validUntil ? quote.validUntil.toISOString() : null,
      dueAt: null,
      paymentTerms: quote.paymentTerms,
      netSubtotalPence: toNum(quote.netSubtotalPence),
      vatAmountPence: toNum(quote.vatAmountPence),
      grandTotalPence: toNum(quote.grandTotalPence),
      outstandingPence: null,
      business: { name: quote.business.name, phone: quote.business.phone, email: quote.business.email },
      lineItems: quote.lineItems.map((l) => ({
        description: l.description,
        quantity: l.quantity,
        unit: l.unit,
        totalPence: toNum(l.totalPence),
      })),
      bankAccountName: settings?.bankAccountName ?? null,
      bankSortCode: settings?.bankSortCode ?? null,
      bankAccountNumber: settings?.bankAccountNumber ?? null,
      bankName: settings?.bankName ?? null,
    };
  }

  const invoice = await db.invoice.findFirst({
    where: { id: link.invoiceId ?? "", businessId: link.businessId },
    select: {
      invoiceNumber: true,
      title: true,
      status: true,
      currency: true,
      issuedAt: true,
      dueAt: true,
      paymentTerms: true,
      netSubtotalPence: true,
      vatAmountPence: true,
      grandTotalPence: true,
      payments: { select: { amountPence: true } },
      business: { select: { name: true, phone: true, email: true, settings: { select: { bankAccountName: true, bankSortCode: true, bankAccountNumber: true, bankName: true } } } },
      lineItems: {
        orderBy: { sortOrder: "asc" },
        select: { description: true, quantity: true, unit: true, subtotalPence: true },
      },
    },
  });
  if (!invoice) throw new ApiError("Document not found", 404);

  const paid = invoice.payments.reduce((acc, p) => acc + Number(p.amountPence), 0);
  const grand = toNum(invoice.grandTotalPence) ?? 0;
  const settings = invoice.business.settings;
  return {
    documentType: "INVOICE",
    number: invoice.invoiceNumber,
    title: invoice.title,
    status: invoice.status,
    currency: invoice.currency,
    issuedAt: invoice.issuedAt ? invoice.issuedAt.toISOString() : null,
    validUntil: null,
    dueAt: invoice.dueAt ? invoice.dueAt.toISOString() : null,
    paymentTerms: invoice.paymentTerms,
    netSubtotalPence: toNum(invoice.netSubtotalPence),
    vatAmountPence: toNum(invoice.vatAmountPence),
    grandTotalPence: grand,
    outstandingPence: Math.max(0, grand - paid),
    business: { name: invoice.business.name, phone: invoice.business.phone, email: invoice.business.email },
    lineItems: invoice.lineItems.map((l) => ({
      description: l.description,
      quantity: l.quantity,
      unit: l.unit,
      totalPence: toNum(l.subtotalPence),
    })),
    bankAccountName: settings?.bankAccountName ?? null,
    bankSortCode: settings?.bankSortCode ?? null,
    bankAccountNumber: settings?.bankAccountNumber ?? null,
    bankName: settings?.bankName ?? null,
  };
}