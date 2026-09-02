import { randomBytes } from "crypto";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { env } from "@/lib/env";
import { tenantId } from "@/server/quotations";
import { writeAudit } from "@/server/audit";
import { log } from "@/lib/log";
import { sendQuoteAcceptedNotification, sendQuoteDeclinedNotification, sendSignedQuoteEmail } from "@/server/email";
import { renderSignedQuotePdf } from "@/server/pdf";
import { saveAttachmentFile } from "@/server/storage";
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
  // Customer acceptance status (quotations only)
  customerAcceptedAt: string | null;
  customerDeclinedAt: string | null;
  customerDeclineReason: string | null;
  acceptedByName: string | null;
  // Terms & conditions + cancellation notice
  termsAndConditions: string | null;
  showCancellationNotice: boolean;
  businessEmail: string | null;
  businessAddress: string | null;
  // Early start consent (quotations only)
  earlyStartConsent: boolean;
  earlyStartConsentDate: string | null;
  earlyStartConsentIp: string | null;
  // Deposit & payment schedule
  depositPercentBp: number | null;
  paymentScheduleJson: string | null;
  settings: {
    defaultDepositPercentBp: number | null;
    requireDeposit: boolean;
  };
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
        customerAcceptedAt: true,
        customerDeclinedAt: true,
        customerDeclineReason: true,
        earlyStartConsent: true,
        earlyStartConsentAt: true,
        earlyStartConsentIp: true,
        depositPercentBp: true,
        paymentScheduleJson: true,
        business: {
          select: {
            name: true,
            phone: true,
            email: true,
            addressLine1: true,
            addressLine2: true,
            city: true,
            county: true,
            postcode: true,
            settings: {
              select: {
                bankAccountName: true,
                bankSortCode: true,
                bankAccountNumber: true,
                bankName: true,
                defaultTermsAndConditions: true,
                includeCancellationNotice: true,
                defaultDepositPercentBp: true,
                requireDeposit: true,
              },
            },
          },
        },
        lineItems: {
          orderBy: { sortOrder: "asc" },
          select: { description: true, quantity: true, unit: true, totalPence: true },
        },
        shareLinks: {
          where: { acceptedAt: { not: null } },
          orderBy: { acceptedAt: "desc" },
          take: 1,
          select: { acceptedByName: true, acceptedAt: true },
        },
      },
    });
    if (!quote) throw new ApiError("Document not found", 404);
    const settings = quote.business.settings;
    const latestAcceptance = quote.shareLinks[0] ?? null;
    const businessAddress = [
      quote.business.addressLine1,
      quote.business.addressLine2,
      quote.business.city,
      quote.business.county,
      quote.business.postcode,
    ].filter(Boolean).join(", ") || null;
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
      customerAcceptedAt: quote.customerAcceptedAt ? quote.customerAcceptedAt.toISOString() : null,
      customerDeclinedAt: quote.customerDeclinedAt ? quote.customerDeclinedAt.toISOString() : null,
      customerDeclineReason: quote.customerDeclineReason ?? null,
      acceptedByName: latestAcceptance?.acceptedByName ?? null,
      termsAndConditions: settings?.defaultTermsAndConditions ?? null,
      showCancellationNotice: settings?.includeCancellationNotice ?? true,
      businessEmail: quote.business.email ?? null,
      businessAddress,
      earlyStartConsent: quote.earlyStartConsent,
      earlyStartConsentDate: quote.earlyStartConsentAt ? quote.earlyStartConsentAt.toISOString() : null,
      earlyStartConsentIp: quote.earlyStartConsentIp ?? null,
      depositPercentBp: quote.depositPercentBp ?? null,
      paymentScheduleJson: quote.paymentScheduleJson ?? null,
      settings: {
        defaultDepositPercentBp: settings?.defaultDepositPercentBp ?? null,
        requireDeposit: settings?.requireDeposit ?? false,
      },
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
    customerAcceptedAt: null,
    customerDeclinedAt: null,
    customerDeclineReason: null,
    acceptedByName: null,
    termsAndConditions: null,
    showCancellationNotice: false,
    businessEmail: invoice.business.email ?? null,
    businessAddress: null,
    earlyStartConsent: false,
    earlyStartConsentDate: null,
    earlyStartConsentIp: null,
    depositPercentBp: null,
    paymentScheduleJson: null,
    settings: {
      defaultDepositPercentBp: null,
      requireDeposit: false,
    },
  };
}

// ---------------------------------------------------------------------------
// Quote acceptance workflow
// ---------------------------------------------------------------------------

export interface AcceptQuoteInput {
  name: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** Accept a quotation via its share link. Records the typed name as an
 *  e-signature with audit trail (IP, browser, timestamp). Updates the
 *  quotation status to ACCEPTED. */
export async function acceptQuote(token: string, input: AcceptQuoteInput) {
  const link = await getShareLink(token);
  if (link.documentType !== "QUOTATION") {
    throw new ApiError("This link is for an invoice, not a quotation.", 400);
  }
  if (!link.quotationId) {
    throw new ApiError("Invalid share link", 400);
  }

  const quote = await db.quotation.findFirst({
    where: { id: link.quotationId, businessId: link.businessId },
    select: {
      id: true,
      status: true,
      customerAcceptedAt: true,
      quoteNumber: true,
      title: true,
      businessId: true,
      client: { select: { name: true, companyName: true, email: true } },
    },
  });
  if (!quote) throw new ApiError("Quotation not found", 404);

  if (quote.customerAcceptedAt) {
    throw new ApiError("This quotation has already been accepted.", 409);
  }
  if (quote.status === "REJECTED" || quote.status === "ARCHIVED") {
    throw new ApiError(`Cannot accept a quotation with status "${quote.status}".`, 409);
  }

  const now = new Date();
  const name = input.name.trim();
  if (!name) {
    throw new ApiError("Name is required to accept.", 400);
  }

  // Update share link with acceptance details
  await db.shareLink.update({
    where: { id: link.id },
    data: {
      acceptedAt: now,
      acceptedByName: name,
      acceptedByIp: input.ipAddress ?? null,
      acceptedByUA: input.userAgent ?? null,
    },
  });

  // Update quotation status and acceptance fields
  await db.quotation.update({
    where: { id: quote.id },
    data: {
      status: "ACCEPTED",
      customerAcceptedAt: now,
      acceptanceToken: token,
    },
  });

  await writeAudit({
    action: "quote.accepted_by_customer",
    businessId: quote.businessId,
    quotationId: quote.id,
    metadata: {
      acceptedByName: name,
      shareLinkId: link.id,
    },
    ip: input.ipAddress ?? null,
  });

  // Notify business owner (best-effort, non-blocking)
  void sendQuoteAcceptedNotification(quote.businessId, quote.quoteNumber, name).catch(() => {});

  log("info", "shares.quote_accepted", {
    quoteNumber: quote.quoteNumber,
    acceptedByName: name,
    token: token.slice(0, 8) + "...",
  });

  return {
    acceptedAt: now,
    acceptedByName: name,
    quoteNumber: quote.quoteNumber,
    status: "ACCEPTED" as const,
  };
}

// ---------------------------------------------------------------------------
// Quote digital signing workflow
// ---------------------------------------------------------------------------

export interface SignQuoteInput {
  name: string;
  signatureDataUrl: string;
  ipAddress?: string | null;
  userAgent?: string | null;
  earlyStartConsent?: boolean;
}

/** Sign a quotation via its share link. Embeds the drawn signature into the
 *  PDF, saves the signed PDF to storage, records the acceptance with audit
 *  trail (IP, browser, timestamp), updates the quotation status to ACCEPTED,
 *  and emails the signed PDF to the business owner. */
export async function signQuote(token: string, input: SignQuoteInput) {
  const link = await getShareLink(token);
  if (link.documentType !== "QUOTATION") {
    throw new ApiError("This link is for an invoice, not a quotation.", 400);
  }
  if (!link.quotationId) {
    throw new ApiError("Invalid share link", 400);
  }

  const quote = await db.quotation.findFirst({
    where: { id: link.quotationId, businessId: link.businessId },
    select: {
      id: true,
      status: true,
      customerAcceptedAt: true,
      quoteNumber: true,
      title: true,
      businessId: true,
      client: { select: { name: true, companyName: true, email: true } },
    },
  });
  if (!quote) throw new ApiError("Quotation not found", 404);

  if (quote.customerAcceptedAt) {
    throw new ApiError("This quotation has already been accepted.", 409);
  }
  if (quote.status === "REJECTED" || quote.status === "ARCHIVED") {
    throw new ApiError(`Cannot accept a quotation with status "${quote.status}".`, 409);
  }

  const now = new Date();
  const name = input.name.trim();
  if (!name) {
    throw new ApiError("Name is required to sign.", 400);
  }
  if (!input.signatureDataUrl) {
    throw new ApiError("Signature is required.", 400);
  }

  // Look up the business owner for PDF rendering
  const business = await db.business.findFirst({
    where: { id: quote.businessId },
    select: { ownerId: true },
  });
  if (!business) throw new ApiError("Business not found", 404);

  // Render the signed PDF with the embedded signature
  const signedPdfBuffer = await renderSignedQuotePdf(
    business.ownerId,
    quote.id,
    input.signatureDataUrl,
    name,
    input.ipAddress ?? null,
  );

  // Save the signed PDF to storage
  const signedPdfFilename = `${quote.quoteNumber}_signed.pdf`;
  const signedPdfPath = await saveAttachmentFile(
    quote.businessId,
    quote.id,
    signedPdfFilename,
    signedPdfBuffer,
  );

  // Update share link with acceptance + signed PDF details
  await db.shareLink.update({
    where: { id: link.id },
    data: {
      acceptedAt: now,
      acceptedByName: name,
      acceptedByIp: input.ipAddress ?? null,
      acceptedByUA: input.userAgent ?? null,
      signedPdfPath,
    },
  });

  // Update quotation status and acceptance fields
  await db.quotation.update({
    where: { id: quote.id },
    data: {
      status: "ACCEPTED",
      customerAcceptedAt: now,
      acceptanceToken: token,
      earlyStartConsent: input.earlyStartConsent ?? false,
      earlyStartConsentIp: input.earlyStartConsent ? (input.ipAddress ?? null) : null,
      earlyStartConsentAt: input.earlyStartConsent ? now : null,
    },
  });

  await writeAudit({
    action: "quote.signed_by_customer",
    businessId: quote.businessId,
    quotationId: quote.id,
    metadata: {
      acceptedByName: name,
      shareLinkId: link.id,
      signedPdfPath,
    },
    ip: input.ipAddress ?? null,
  });

  // Email the signed PDF to the business owner (best-effort, non-blocking)
  void sendSignedQuoteEmail(
    quote.businessId,
    quote.quoteNumber,
    name,
    signedPdfBuffer,
  ).catch(() => {});

  log("info", "shares.quote_signed", {
    quoteNumber: quote.quoteNumber,
    acceptedByName: name,
    token: token.slice(0, 8) + "...",
  });

  return {
    acceptedAt: now,
    acceptedByName: name,
    quoteNumber: quote.quoteNumber,
    status: "ACCEPTED" as const,
    signedPdfPath,
  };
}

export interface DeclineQuoteInput {
  name?: string;
  reason?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** Decline a quotation via its share link. Records optional name and reason. */
export async function declineQuote(token: string, input: DeclineQuoteInput) {
  const link = await getShareLink(token);
  if (link.documentType !== "QUOTATION") {
    throw new ApiError("This link is for an invoice, not a quotation.", 400);
  }
  if (!link.quotationId) {
    throw new ApiError("Invalid share link", 400);
  }

  const quote = await db.quotation.findFirst({
    where: { id: link.quotationId, businessId: link.businessId },
    select: {
      id: true,
      status: true,
      customerDeclinedAt: true,
      customerAcceptedAt: true,
      quoteNumber: true,
      businessId: true,
    },
  });
  if (!quote) throw new ApiError("Quotation not found", 404);

  if (quote.customerAcceptedAt) {
    throw new ApiError("This quotation has already been accepted and cannot be declined.", 409);
  }
  if (quote.customerDeclinedAt) {
    throw new ApiError("This quotation has already been declined.", 409);
  }
  if (quote.status === "REJECTED" || quote.status === "ARCHIVED") {
    throw new ApiError(`Quotation already has status "${quote.status}".`, 409);
  }

  const now = new Date();
  const name = input.name?.trim() || null;
  const reason = input.reason?.trim() || null;

  // Update share link
  await db.shareLink.update({
    where: { id: link.id },
    data: {
      declinedAt: now,
      declineReason: reason,
      acceptedByName: name,
      acceptedByIp: input.ipAddress ?? null,
      acceptedByUA: input.userAgent ?? null,
    },
  });

  // Update quotation
  await db.quotation.update({
    where: { id: quote.id },
    data: {
      status: "REJECTED",
      customerDeclinedAt: now,
      customerDeclineReason: reason,
    },
  });

  await writeAudit({
    action: "quote.declined_by_customer",
    businessId: quote.businessId,
    quotationId: quote.id,
    metadata: {
      acceptedByName: name,
      declineReason: reason,
      shareLinkId: link.id,
    },
    ip: input.ipAddress ?? null,
  });

  // Notify business owner (best-effort, non-blocking)
  void sendQuoteDeclinedNotification(quote.businessId, quote.quoteNumber, reason).catch(() => {});

  log("info", "shares.quote_declined", {
    quoteNumber: quote.quoteNumber,
    declineReason: reason,
    token: token.slice(0, 8) + "...",
  });

  return {
    declinedAt: now,
    quoteNumber: quote.quoteNumber,
    status: "REJECTED" as const,
  };
}