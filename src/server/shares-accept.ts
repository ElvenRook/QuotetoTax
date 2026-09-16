import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { writeAudit } from "@/server/audit";
import { log } from "@/lib/log";
import { sendQuoteAcceptedNotification, sendQuoteDeclinedNotification, sendSignedQuoteEmail } from "@/server/email";
import { renderSignedQuotePdf } from "@/server/pdf";
import { saveAttachmentFile } from "@/server/storage";
import { getShareLink } from "./shares-core";
import { dispatchWebhookEvent } from "@/server/webhooks";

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

  // Atomically claim acceptance inside a transaction to prevent race conditions
  // where two concurrent requests both pass the null-check and overwrite each other.
  await db.$transaction(async (tx) => {
    const q = await tx.quotation.findFirst({
      where: { id: quote.id },
      select: { customerAcceptedAt: true, customerDeclinedAt: true, status: true },
    });
    if (!q) throw new ApiError("Quotation not found", 404);
    if (q.customerAcceptedAt) throw new ApiError("This quotation has already been accepted.", 409);
    if (q.status === "REJECTED" || q.status === "ARCHIVED") {
      throw new ApiError(`Cannot accept a quotation with status "${q.status}".`, 409);
    }

    const result = await tx.quotation.updateMany({
      where: { id: quote.id, customerAcceptedAt: null },
      data: {
        status: "ACCEPTED",
        customerAcceptedAt: now,
        acceptanceToken: token,
      },
    });
    if (result.count === 0) throw new ApiError("This quotation has already been accepted.", 409);
  });

  // Update share link with acceptance details (outside transaction — non-critical)
  await db.shareLink.update({
    where: { id: link.id },
    data: {
      acceptedAt: now,
      acceptedByName: name,
      acceptedByIp: input.ipAddress ?? null,
      acceptedByUA: input.userAgent ?? null,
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
  void sendQuoteAcceptedNotification(quote.businessId, quote.quoteNumber, name).catch((e) => log("warn", "fire_and_forget.quote_accepted_notification_failed", { error: e instanceof Error ? e.message : String(e) }));

  // Fire-and-forget: dispatch webhook event
  dispatchWebhookEvent(quote.businessId, "quotation.accepted", quote.id).catch(() => {});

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
    select: { ownerId: true, id: true },
  });
  if (!business) throw new ApiError("Business not found", 404);

  // Render the signed PDF with the embedded signature
  const signedPdfBuffer = await renderSignedQuotePdf(
    business.ownerId,
    business.id,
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

  // Atomically claim acceptance inside a transaction to prevent race conditions
  await db.$transaction(async (tx) => {
    const q = await tx.quotation.findFirst({
      where: { id: quote.id },
      select: { customerAcceptedAt: true, status: true },
    });
    if (!q) throw new ApiError("Quotation not found", 404);
    if (q.customerAcceptedAt) throw new ApiError("This quotation has already been accepted.", 409);
    if (q.status === "REJECTED" || q.status === "ARCHIVED") {
      throw new ApiError(`Cannot accept a quotation with status "${q.status}".`, 409);
    }

    const result = await tx.quotation.updateMany({
      where: { id: quote.id, customerAcceptedAt: null },
      data: {
        status: "ACCEPTED",
        customerAcceptedAt: now,
        acceptanceToken: token,
        earlyStartConsent: input.earlyStartConsent ?? false,
        earlyStartConsentIp: input.earlyStartConsent ? (input.ipAddress ?? null) : null,
        earlyStartConsentAt: input.earlyStartConsent ? now : null,
      },
    });
    if (result.count === 0) throw new ApiError("This quotation has already been accepted.", 409);
  });

  // Update share link with acceptance + signed PDF details (outside transaction)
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
  ).catch((e) => log("warn", "fire_and_forget.signed_quote_email_failed", { error: e instanceof Error ? e.message : String(e) }));

  // Fire-and-forget: dispatch webhook event
  dispatchWebhookEvent(quote.businessId, "quotation.accepted", quote.id).catch(() => {});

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

  // Atomically claim decline inside a transaction to prevent race conditions
  await db.$transaction(async (tx) => {
    const q = await tx.quotation.findFirst({
      where: { id: quote.id },
      select: { customerAcceptedAt: true, customerDeclinedAt: true, status: true },
    });
    if (!q) throw new ApiError("Quotation not found", 404);
    if (q.customerAcceptedAt) throw new ApiError("This quotation has already been accepted and cannot be declined.", 409);
    if (q.customerDeclinedAt) throw new ApiError("This quotation has already been declined.", 409);
    if (q.status === "REJECTED" || q.status === "ARCHIVED") {
      throw new ApiError(`Quotation already has status "${q.status}".`, 409);
    }

    const result = await tx.quotation.updateMany({
      where: { id: quote.id, customerDeclinedAt: null, customerAcceptedAt: null },
      data: {
        status: "REJECTED",
        customerDeclinedAt: now,
        customerDeclineReason: reason,
      },
    });
    if (result.count === 0) throw new ApiError("This quotation has already been actioned.", 409);
    return true;
  });

  // Update share link (outside transaction — non-critical)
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
  void sendQuoteDeclinedNotification(quote.businessId, quote.quoteNumber, reason).catch((e) => log("warn", "fire_and_forget.quote_declined_notification_failed", { error: e instanceof Error ? e.message : String(e) }));

  // Fire-and-forget: dispatch webhook event
  dispatchWebhookEvent(quote.businessId, "quotation.rejected", quote.id).catch(() => {});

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
