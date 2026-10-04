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
import { retainUntilFor } from "@/lib/retention";
import { RETAIN_REJECTED_QUOTES_YEARS } from "@/server/quotations-gdpr";
import type { PortalContext } from "@/server/portal-auth";

// ---------------------------------------------------------------------------
// Quote acceptance workflow — one shared implementation, two auth contexts:
//   • share link  — the token IS the capability (getShareLink resolves it)
//   • portal session — requirePortalSession() resolves clientId + businessId
// Both paths run the same guards, transaction, audit, notifications and
// webhook dispatch so there is no behaviour drift between them.
// ---------------------------------------------------------------------------

/** Reference to the share link the action came through, when there is one.
 *  Portal actions may have no link at all; when the quotation has been shared
 *  we stamp the latest link so the share page stays consistent. */
interface AcceptanceLinkRef {
  id: string;
  token: string;
}

interface AcceptanceActor {
  ipAddress?: string | null;
  userAgent?: string | null;
}

type AcceptanceSource = "share" | "portal";

const QUOTE_SELECT = {
  id: true,
  status: true,
  customerAcceptedAt: true,
  customerDeclinedAt: true,
  quoteNumber: true,
  businessId: true,
} as const;

type AcceptanceQuote = {
  id: string;
  status: string;
  customerAcceptedAt: Date | null;
  customerDeclinedAt: Date | null;
  quoteNumber: string;
  businessId: string;
};

function assertCanAccept(quote: AcceptanceQuote): void {
  if (quote.customerAcceptedAt) {
    throw new ApiError("This quotation has already been accepted.", 409);
  }
  if (quote.status === "REJECTED" || quote.status === "ARCHIVED") {
    throw new ApiError(`Cannot accept a quotation with status "${quote.status}".`, 409);
  }
}

function assertCanDecline(quote: AcceptanceQuote): void {
  if (quote.customerAcceptedAt) {
    throw new ApiError("This quotation has already been accepted and cannot be declined.", 409);
  }
  if (quote.customerDeclinedAt) {
    throw new ApiError("This quotation has already been declined.", 409);
  }
  if (quote.status === "REJECTED" || quote.status === "ARCHIVED") {
    throw new ApiError(`Quotation already has status "${quote.status}".`, 409);
  }
}

/** Stop automatic quote follow-ups once the customer has actioned the quote.
 *  Dynamic import mirrors setQuoteStatus (src/server/quotations.ts) to avoid a
 *  reminders ↔ quotations import cycle. */
function cancelFollowUps(quotationId: string): void {
  void import("@/server/reminders")
    .then((m) => m.cancelFollowUpsForQuotation(quotationId))
    .catch((e) =>
      log("warn", "fire_and_forget.cancel_quote_followups_failed", {
        error: e instanceof Error ? e.message : String(e),
      }),
    );
}

async function latestShareLinkRef(quotationId: string, businessId: string): Promise<AcceptanceLinkRef | null> {
  const link = await db.shareLink.findFirst({
    where: { quotationId, businessId },
    orderBy: { createdAt: "desc" },
    select: { id: true, token: true },
  });
  return link ? { id: link.id, token: link.token } : null;
}

/** Shared acceptance core: typed-name accept, optionally with a drawn
 *  signature (signed PDF rendered + stored before the atomic claim). */
async function performAcceptance(
  quote: AcceptanceQuote,
  link: AcceptanceLinkRef | null,
  input: AcceptanceActor & { name: string },
  opts: {
    source: AcceptanceSource;
    /** Share-link token stamped onto Quotation.acceptanceToken (share only). */
    acceptanceToken?: string;
    /** Drawn signature — when present the quotation is e-signed, not just accepted. */
    sign?: { signatureDataUrl: string; earlyStartConsent: boolean };
  },
) {
  const now = new Date();
  const name = input.name.trim();
  if (!name) {
    throw new ApiError(opts.sign ? "Name is required to sign." : "Name is required to accept.", 400);
  }
  assertCanAccept(quote);

  let signedPdfPath: string | null = null;
  let signedPdfBuffer: Buffer | null = null;
  if (opts.sign) {
    if (!opts.sign.signatureDataUrl) {
      throw new ApiError("Signature is required.", 400);
    }

    // Look up the business owner for PDF rendering
    const business = await db.business.findFirst({
      where: { id: quote.businessId },
      select: { ownerId: true, id: true },
    });
    if (!business) throw new ApiError("Business not found", 404);

    signedPdfBuffer = await renderSignedQuotePdf(
      business.ownerId,
      business.id,
      quote.id,
      opts.sign.signatureDataUrl,
      name,
      input.ipAddress ?? null,
    );
    signedPdfPath = await saveAttachmentFile(
      quote.businessId,
      quote.id,
      `${quote.quoteNumber}_signed.pdf`,
      signedPdfBuffer,
    );
  }

  // Atomically claim acceptance inside a transaction to prevent race conditions
  // where two concurrent requests both pass the null-check and overwrite each other.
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
      where: { id: quote.id, businessId: quote.businessId, customerAcceptedAt: null },
      data: {
        status: "ACCEPTED",
        customerAcceptedAt: now,
        customerAcceptedByName: name,
        // Lifecycle parity with the owner-side setQuoteStatus(ACCEPTED) path.
        acceptedAt: now,
        ...(opts.acceptanceToken ? { acceptanceToken: opts.acceptanceToken } : {}),
        ...(signedPdfPath ? { signedPdfPath } : {}),
        ...(opts.sign
          ? {
              earlyStartConsent: opts.sign.earlyStartConsent,
              earlyStartConsentIp: opts.sign.earlyStartConsent ? (input.ipAddress ?? null) : null,
              earlyStartConsentAt: opts.sign.earlyStartConsent ? now : null,
            }
          : {}),
      },
    });
    if (result.count === 0) throw new ApiError("This quotation has already been accepted.", 409);
  });

  // Stamp the share link when there is one (outside transaction — non-critical)
  if (link) {
    await db.shareLink.update({
      where: { id: link.id },
      data: {
        acceptedAt: now,
        acceptedByName: name,
        acceptedByIp: input.ipAddress ?? null,
        acceptedByUA: input.userAgent ?? null,
        ...(signedPdfPath ? { signedPdfPath } : {}),
      },
    });
  }

  await writeAudit({
    action: opts.sign ? "quote.signed_by_customer" : "quote.accepted_by_customer",
    businessId: quote.businessId,
    quotationId: quote.id,
    metadata: {
      acceptedByName: name,
      source: opts.source,
      ...(link ? { shareLinkId: link.id } : {}),
      ...(signedPdfPath ? { signedPdfPath } : {}),
    },
    ip: input.ipAddress ?? null,
  });

  if (signedPdfBuffer) {
    // Email the signed PDF to the business owner (best-effort, non-blocking)
    void sendSignedQuoteEmail(quote.businessId, quote.quoteNumber, name, signedPdfBuffer).catch((e) =>
      log("warn", "fire_and_forget.signed_quote_email_failed", {
        error: e instanceof Error ? e.message : String(e),
      }),
    );
  } else {
    // Notify business owner (best-effort, non-blocking)
    void sendQuoteAcceptedNotification(quote.businessId, quote.quoteNumber, name).catch((e) =>
      log("warn", "fire_and_forget.quote_accepted_notification_failed", {
        error: e instanceof Error ? e.message : String(e),
      }),
    );
  }

  // Fire-and-forget: dispatch webhook event
  dispatchWebhookEvent(quote.businessId, "quotation.accepted", quote.id).catch(() => {});

  cancelFollowUps(quote.id);

  log("info", "shares.quote_accepted", {
    quoteNumber: quote.quoteNumber,
    acceptedByName: name,
    source: opts.source,
    ...(link ? { token: link.token.slice(0, 8) + "..." } : {}),
  });

  return {
    acceptedAt: now,
    acceptedByName: name,
    quoteNumber: quote.quoteNumber,
    status: "ACCEPTED" as const,
    ...(signedPdfPath ? { signedPdfPath } : {}),
  };
}

/** Shared decline core: optional name + reason, GDPR retention stamp, audit,
 *  owner notification and webhook — identical for share and portal callers. */
async function performDecline(
  quote: AcceptanceQuote,
  link: AcceptanceLinkRef | null,
  input: AcceptanceActor & { name?: string; reason?: string },
  opts: { source: AcceptanceSource },
) {
  const now = new Date();
  const name = input.name?.trim() || null;
  const reason = input.reason?.trim() || null;
  assertCanDecline(quote);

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
      where: { id: quote.id, businessId: quote.businessId, customerDeclinedAt: null, customerAcceptedAt: null },
      data: {
        status: "REJECTED",
        customerDeclinedAt: now,
        customerDeclineReason: reason,
        // Lifecycle parity with the owner-side setQuoteStatus(REJECTED) path —
        // keeps rejected quotes visible to the GDPR retention purge.
        rejectedAt: now,
        retainedUntil: retainUntilFor(now, RETAIN_REJECTED_QUOTES_YEARS),
      },
    });
    if (result.count === 0) throw new ApiError("This quotation has already been actioned.", 409);
  });

  // Stamp the share link when there is one (outside transaction — non-critical)
  if (link) {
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
  }

  await writeAudit({
    action: "quote.declined_by_customer",
    businessId: quote.businessId,
    quotationId: quote.id,
    metadata: {
      acceptedByName: name,
      declineReason: reason,
      source: opts.source,
      ...(link ? { shareLinkId: link.id } : {}),
    },
    ip: input.ipAddress ?? null,
  });

  // Notify business owner (best-effort, non-blocking)
  void sendQuoteDeclinedNotification(quote.businessId, quote.quoteNumber, reason).catch((e) =>
    log("warn", "fire_and_forget.quote_declined_notification_failed", {
      error: e instanceof Error ? e.message : String(e),
    }),
  );

  // Fire-and-forget: dispatch webhook event
  dispatchWebhookEvent(quote.businessId, "quotation.rejected", quote.id).catch(() => {});

  cancelFollowUps(quote.id);

  log("info", "shares.quote_declined", {
    quoteNumber: quote.quoteNumber,
    declineReason: reason,
    source: opts.source,
    ...(link ? { token: link.token.slice(0, 8) + "..." } : {}),
  });

  return {
    declinedAt: now,
    quoteNumber: quote.quoteNumber,
    status: "REJECTED" as const,
  };
}

// ---------------------------------------------------------------------------
// Share-link callers (token IS the capability)
// ---------------------------------------------------------------------------

async function loadQuoteViaShareToken(token: string): Promise<{ quote: AcceptanceQuote; link: AcceptanceLinkRef }> {
  const link = await getShareLink(token);
  if (link.documentType !== "QUOTATION") {
    throw new ApiError("This link is for an invoice, not a quotation.", 400);
  }
  if (!link.quotationId) {
    throw new ApiError("Invalid share link", 400);
  }

  const quote = await db.quotation.findFirst({
    where: { id: link.quotationId, businessId: link.businessId },
    select: QUOTE_SELECT,
  });
  if (!quote) throw new ApiError("Quotation not found", 404);

  return { quote, link: { id: link.id, token: link.token } };
}

export interface AcceptQuoteInput {
  name: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** Accept a quotation via its share link. Records the typed name as an
 *  e-signature with audit trail (IP, browser, timestamp). Updates the
 *  quotation status to ACCEPTED. */
export async function acceptQuote(token: string, input: AcceptQuoteInput) {
  const { quote, link } = await loadQuoteViaShareToken(token);
  return performAcceptance(quote, link, input, { source: "share", acceptanceToken: token });
}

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
  const { quote, link } = await loadQuoteViaShareToken(token);
  return performAcceptance(
    quote,
    link,
    { name: input.name, ipAddress: input.ipAddress, userAgent: input.userAgent },
    {
      source: "share",
      acceptanceToken: token,
      sign: {
        signatureDataUrl: input.signatureDataUrl,
        earlyStartConsent: input.earlyStartConsent ?? false,
      },
    },
  );
}

export interface DeclineQuoteInput {
  name?: string;
  reason?: string;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/** Decline a quotation via its share link. Records optional name and reason. */
export async function declineQuote(token: string, input: DeclineQuoteInput) {
  const { quote, link } = await loadQuoteViaShareToken(token);
  return performDecline(quote, link, input, { source: "share" });
}

// ---------------------------------------------------------------------------
// Portal-session callers (requirePortalSession → clientId + businessId)
// ---------------------------------------------------------------------------

async function loadQuoteViaPortal(ctx: PortalContext, quotationId: string): Promise<AcceptanceQuote> {
  const quote = await db.quotation.findFirst({
    where: { id: quotationId, businessId: ctx.businessId, clientId: ctx.clientId },
    select: QUOTE_SELECT,
  });
  if (!quote) throw new ApiError("Quotation not found", 404);
  return quote;
}

/** Sign a quotation from inside the client portal. Scoped to the session's
 *  client + business; reuses the exact acceptance core (audit, notifications,
 *  webhooks, follow-up cancellation) as the share-link path. */
export async function portalSignQuote(ctx: PortalContext, quotationId: string, input: SignQuoteInput) {
  const quote = await loadQuoteViaPortal(ctx, quotationId);
  const link = await latestShareLinkRef(quote.id, quote.businessId);
  return performAcceptance(
    quote,
    link,
    { name: input.name, ipAddress: input.ipAddress, userAgent: input.userAgent },
    {
      source: "portal",
      sign: {
        signatureDataUrl: input.signatureDataUrl,
        earlyStartConsent: input.earlyStartConsent ?? false,
      },
    },
  );
}

/** Decline a quotation from inside the client portal. Scoped to the session's
 *  client + business; same core as the share-link path. */
export async function portalDeclineQuote(ctx: PortalContext, quotationId: string, input: DeclineQuoteInput) {
  const quote = await loadQuoteViaPortal(ctx, quotationId);
  const link = await latestShareLinkRef(quote.id, quote.businessId);
  return performDecline(quote, link, input, { source: "portal" });
}
