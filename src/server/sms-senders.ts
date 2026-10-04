import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { log } from "@/lib/log";
import { retry } from "@/lib/retry";
import { formatPenceAsGBP } from "@/lib/money";
import {
  getTransportForBusiness,
  smsBreaker,
  smsFailureMessage,
  smsRetryable,
} from "@/server/sms-transport";

// ----------------------------------------------------------------------------
// Shared helper — create → send → update pattern (mirrors email sendAndRecord)
// ----------------------------------------------------------------------------

interface SendSmsAndRecordOpts {
  businessId: string;
  quotationId?: string;
  invoiceId?: string;
  to: string;
  body: string;
  throwOnFailure?: boolean;
  logLabel?: string;
}

async function sendSmsAndRecord(opts: SendSmsAndRecordOpts & { throwOnFailure: true }): Promise<{ record: { id: string } }>;
async function sendSmsAndRecord(opts: SendSmsAndRecordOpts & { throwOnFailure?: false }): Promise<{ record: { id: string } } | null>;
async function sendSmsAndRecord(opts: SendSmsAndRecordOpts): Promise<{ record: { id: string } } | null> {
  const transport = await getTransportForBusiness(opts.businessId);
  if (!transport) {
    if (opts.throwOnFailure) {
      throw new ApiError("SMS sending is not configured for this instance.", 503);
    }
    return null;
  }

  const biz = await db.business.findUnique({ where: { id: opts.businessId }, select: { organizationId: true } });

  const record = await db.smsRecord.create({
    data: {
      businessId: opts.businessId,
      organizationId: biz?.organizationId ?? "",
      quotationId: opts.quotationId,
      invoiceId: opts.invoiceId,
      to: opts.to,
      body: opts.body,
      provider: transport.name,
      status: "PENDING",
    },
  });

  try {
    const sent = await smsBreaker.call(
      () =>
        retry(
          () => transport.send({ to: opts.to, body: opts.body }),
          { attempts: 3, baseDelayMs: 300, maxDelayMs: 2000, isRetryable: smsRetryable },
        ),
    );

    await db.smsRecord.update({
      where: { id: record.id },
      data: {
        status: "SENT",
        providerMessageId: sent.providerMessageId,
        sentAt: new Date(),
        attempts: { increment: 1 },
      },
    });

    log("info", "sms_sent", { recordId: record.id, to: opts.to, provider: transport.name, label: opts.logLabel });
    return { record };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await db.smsRecord.update({
      where: { id: record.id },
      data: { status: "FAILED", error: msg.slice(0, 2000), failedAt: new Date(), attempts: { increment: 1 } },
    }).catch(() => {});

    log("error", "sms_failed", { recordId: record.id, to: opts.to, error: msg, label: opts.logLabel });

    if (opts.throwOnFailure) {
      throw new ApiError(smsFailureMessage(e), 502);
    }
    return null;
  }
}

// ----------------------------------------------------------------------------
// Transactional SMS senders
// ----------------------------------------------------------------------------

/** Send a test SMS to verify provider configuration. */
export async function sendTestSms(to: string): Promise<void> {
  await sendSmsAndRecord({
    businessId: "test",
    to,
    body: "Test SMS from QuotetoTax. If you received this, your SMS provider is configured correctly.",
    throwOnFailure: true,
    logLabel: "test-sms",
  });
}

/** Notify the business owner when a quotation is accepted. */
export async function sendQuoteAcceptedSms(
  businessId: string,
  quotationId: string,
  ownerPhone: string,
  clientName: string,
  totalPence: number,
): Promise<void> {
  const body = `${clientName} accepted your quotation for ${formatPenceAsGBP(totalPence)}. Log in to view details.`;
  await sendSmsAndRecord({
    businessId,
    quotationId,
    to: ownerPhone,
    body,
    throwOnFailure: false,
    logLabel: "quote-accepted",
  });
}

/** Notify the business owner when a quotation is declined. */
export async function sendQuoteDeclinedSms(
  businessId: string,
  quotationId: string,
  ownerPhone: string,
  clientName: string,
): Promise<void> {
  const body = `${clientName} declined your quotation. Log in to view details.`;
  await sendSmsAndRecord({
    businessId,
    quotationId,
    to: ownerPhone,
    body,
    throwOnFailure: false,
    logLabel: "quote-declined",
  });
}

/** Send an invoice to the client via SMS (with share link). */
export async function sendInvoiceSms(
  businessId: string,
  invoiceId: string,
  clientPhone: string,
  invoiceNumber: string,
  totalPence: number,
  shareUrl: string,
): Promise<void> {
  const body = `You have a new invoice ${invoiceNumber} for ${formatPenceAsGBP(totalPence)} from your tradesperson. View and pay here: ${shareUrl}`;
  await sendSmsAndRecord({
    businessId,
    invoiceId,
    to: clientPhone,
    body,
    throwOnFailure: true,
    logLabel: "invoice-send",
  });
}

/** Send a payment reminder SMS (best-effort — returns null when unconfigured/failed). */
export async function sendPaymentReminderSms(
  businessId: string,
  invoiceId: string,
  clientPhone: string,
  invoiceNumber: string,
  totalPence: number,
  shareUrl: string,
): Promise<{ record: { id: string } } | null> {
  const body = `Friendly reminder: invoice ${invoiceNumber} for ${formatPenceAsGBP(totalPence)} is due. Pay here: ${shareUrl}`;
  return sendSmsAndRecord({
    businessId,
    invoiceId,
    to: clientPhone,
    body,
    throwOnFailure: false,
    logLabel: "payment-reminder",
  });
}

/** Send a quotation to the client via SMS (with share link). */
export async function sendQuoteSms(
  businessId: string,
  quotationId: string,
  clientPhone: string,
  quoteNumber: string,
  totalPence: number,
  shareUrl: string,
): Promise<void> {
  const body = `You have a new quotation ${quoteNumber} for ${formatPenceAsGBP(totalPence)} from your tradesperson. View and accept here: ${shareUrl}`;
  await sendSmsAndRecord({
    businessId,
    quotationId,
    to: clientPhone,
    body,
    throwOnFailure: true,
    logLabel: "quote-send",
  });
}

/** Automated follow-up chaser for a sent quotation (sweep-driven, best-effort). */
export async function sendQuoteFollowUpSms(
  businessId: string,
  quotationId: string,
  clientPhone: string,
  quoteNumber: string,
  totalPence: number,
  shareUrl: string,
): Promise<{ record: { id: string } } | null> {
  const body = `Just following up on quotation ${quoteNumber} for ${formatPenceAsGBP(totalPence)}. Any questions? View it here: ${shareUrl}`;
  return sendSmsAndRecord({
    businessId,
    quotationId,
    to: clientPhone,
    body,
    throwOnFailure: false,
    logLabel: "quote-follow-up",
  });
}

/** Appointment reminder SMS to the customer (day-before / morning-of). */
export async function sendAppointmentSms(
  businessId: string,
  opts: {
    quotationId?: string | null;
    clientPhone: string;
    businessName: string;
    title: string;
    /** Human label for the slot, e.g. "Sat 5 Oct at 09:00". */
    whenLabel: string;
    location?: string | null;
  },
): Promise<{ record: { id: string } } | null> {
  const locationLine = opts.location ? ` Location: ${opts.location}.` : "";
  const body = `${opts.businessName}: reminder — "${opts.title}" on ${opts.whenLabel}.${locationLine} Reply to this number if you need to rearrange.`;
  return sendSmsAndRecord({
    businessId,
    quotationId: opts.quotationId ?? undefined,
    to: opts.clientPhone,
    body,
    throwOnFailure: false,
    logLabel: "appointment-reminder",
  });
}
