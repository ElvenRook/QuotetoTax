import nodemailer, { type Transporter } from "nodemailer";
import { timingSafeEqual } from "crypto";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { env, isEmailConfigured } from "@/lib/env";
import { retry } from "@/lib/retry";
import { CircuitBreaker, CircuitOpenError } from "@/lib/circuit-breaker";
import { getQuoteForOwner, tenantId } from "@/server/quotations";
import { getInvoiceForOwner, tenantId as invoiceTenantId } from "@/server/invoices";
import { renderQuotePdf, renderInvoicePdf } from "@/server/pdf";
import { readAttachmentFile } from "@/server/storage";
import { formatPenceAsGBP } from "@/lib/money";

// ----------------------------------------------------------------------------
// Transport abstraction — SMTP (any provider) or HTTP API (Resend)
// ----------------------------------------------------------------------------

export interface EmailAttachment {
  filename: string;
  content: Buffer;
}

export interface EmailMessage {
  to: string;
  subject: string;
  text: string;
  attachments?: EmailAttachment[];
}

export interface SendEmailResult {
  providerMessageId: string | null;
}

export interface EmailTransport {
  /** Provider name stored on EmailRecord — "smtp" | "resend". */
  readonly name: string;
  send(message: EmailMessage): Promise<SendEmailResult>;
}

let cached: EmailTransport | null = null;
let cachedProvider = "";

/** Build the active transport for the configured EMAIL_PROVIDER, or null when
 *  that provider is not configured. Cached per provider so a re-read picks up
 *  the current env without leaking stale credentials across config changes. */
export function buildTransport(provider: string = env.emailProvider): EmailTransport | null {
  if (provider === "resend") return resendTransport();
  return smtpTransport();
}

function transport(): EmailTransport | null {
  const provider = env.emailProvider;
  if (cached && cachedProvider === provider) return cached;
  cachedProvider = provider;
  cached = buildTransport(provider);
  return cached;
}

/** SMTP transport — nodemailer against any SMTP host (Gmail, Outlook, iCloud,
 *  Zoho, generic). Requires EMAIL_USER / EMAIL_PASS. */
function smtpTransport(): EmailTransport | null {
  if (!env.emailUser || !env.emailPass) return null;
  const nodemailerTransport: Transporter = nodemailer.createTransport({
    host: env.emailHost,
    port: env.emailPort,
    secure: env.emailPort === 465,
    auth: { user: env.emailUser, pass: env.emailPass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
  return {
    name: "smtp",
    async send(message) {
      const sent = await nodemailerTransport.sendMail({
        from: env.emailFrom || env.emailUser,
        to: message.to,
        subject: message.subject,
        text: message.text,
        attachments: message.attachments,
      });
      return { providerMessageId: sent.messageId ?? null };
    },
  };
}

/** Resend transport — HTTP API (any OpenAI-style key works the same way as
 *  BREVO/Postmark would). Requires RESEND_API_KEY + EMAIL_FROM (a sender on a
 *  verified Resend domain). No SDK dependency — plain fetch. */
function resendTransport(): EmailTransport | null {
  if (!env.resendApiKey || !env.emailFrom) return null;
  return {
    name: "resend",
    async send(message) {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.resendApiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: env.emailFrom,
          to: [message.to],
          subject: message.subject,
          text: message.text,
          attachments:
            message.attachments?.map((a) => ({ filename: a.filename, content: a.content.toString("base64") })) ?? [],
        }),
        signal: AbortSignal.timeout(20_000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => "");
        const err = new Error(`Resend API error ${res.status}: ${body.slice(0, 300)}`);
        (err as { status?: number }).status = res.status;
        throw err;
      }
      const data = (await res.json().catch(() => null)) as { id?: string } | null;
      return { providerMessageId: data?.id ?? null };
    },
  };
}

/**
 * Fail-fast guard for mail outages: after 3 consecutive failed sends the
 * breaker opens for 30s, so a down provider turns into an instant error
 * instead of a 10–30s hang per click. In-memory per process — single instance.
 */
const emailBreaker = new CircuitBreaker({ threshold: 3, cooldownMs: 30_000 });

/** Human-readable failure message: outage vs configuration. */
export function emailFailureMessage(e: unknown): string {
  if (e instanceof CircuitOpenError) {
    return "Email service is temporarily unavailable. Please try again in a few minutes.";
  }
  const status = (e as { status?: number }).status ?? (e as { responseCode?: number }).responseCode;
  if (typeof status === "number" && status >= 400 && status < 500 && status !== 429) {
    return "Failed to send email. Check the email provider credentials and sender address.";
  }
  return "Failed to send email. Check the email provider credentials and recipient address.";
}

/** Transient failures worth one retry: socket/network errors, SMTP 4xx replies
 *  (421/450/451/452), HTTP 429 and 5xx. Auth (SMTP 5xx / HTTP 4xx except 429)
 *  and permanent errors are not retried. */
export function emailRetryable(e: unknown): boolean {
  if (!(e instanceof Error)) return true;
  const code = (e as { code?: string }).code;
  if (
    typeof code === "string" &&
    ["ECONNECTION", "ECONNREFUSED", "ETIMEDOUT", "ESOCKET", "ECONNRESET", "EDNS"].includes(code)
  ) {
    return true;
  }
  // fetch network failures surface as TypeError with cause.code (ECONNREFUSED…)
  const causeCode = (e as { cause?: { code?: string } }).cause?.code;
  if (
    typeof causeCode === "string" &&
    ["ECONNECTION", "ECONNREFUSED", "ETIMEDOUT", "ESOCKET", "ECONNRESET", "EDNS", "UND_ERR_CONNECT_TIMEOUT", "UND_ERR_SOCKET"].includes(causeCode)
  ) {
    return true;
  }
  const responseCode = (e as { responseCode?: number }).responseCode;
  if (typeof responseCode === "number") return responseCode >= 400 && responseCode < 500;
  const status = (e as { status?: number }).status;
  if (typeof status === "number") return status === 429 || status >= 500;
  return false;
}

function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{([A-Z_]+)\}/g, (m, key: string) => vars[key] ?? m);
}

/** Read-only status for the settings page — what provider is configured. */
export function emailStatus(): { configured: boolean; provider: string; host: string; from: string } {
  if (!isEmailConfigured()) {
    return { configured: false, provider: env.emailProvider, host: "", from: "" };
  }
  return {
    configured: true,
    provider: env.emailProvider,
    host: env.emailProvider === "resend" ? "api.resend.com" : env.emailHost,
    from: env.emailFrom || "",
  };
}

/** Send a plain test email to prove the configured provider works. */
export async function sendTestEmail(to: string): Promise<void> {
  const send = transport();
  if (!send) throw new ApiError("Email sending is not configured for this instance.", 503);
  await emailBreaker.call(
    () =>
      retry(
        () =>
          send.send({
            to,
            subject: "Test email from Quotation Master",
            text: "If you can read this, your email provider is configured correctly.",
          }),
        { attempts: 2, baseDelayMs: 300, maxDelayMs: 1000, isRetryable: emailRetryable },
      ),
    emailRetryable,
  );
}

/**
 * Send a password-reset link (Better Auth `sendResetPassword`).
 * Best-effort: never throws — Better Auth treats a throw as a 500 and we don't
 * want a broken reset request to leak whether an account exists.
 */
export async function sendPasswordResetEmail(user: { email: string; name?: string }, token: string): Promise<void> {
  const send = transport();
  if (!send) {
    console.error("[email] reset-password skipped: email not configured");
    return;
  }
  try {
    const resetUrl = `${env.appUrl}/auth/reset-password?token=${encodeURIComponent(token)}`;
    const subject = "Reset your Quotation Master password";
    const message = [
      `Hi ${user.name || "there"},`,
      "",
      "We received a request to reset the password for your Quotation Master account.",
      "",
      "Click the link below to choose a new password. It expires in 1 hour.",
      "",
      resetUrl,
      "",
      "If you didn't ask for this, you can safely ignore this email — your password won't change.",
    ].join("\n");
    await emailBreaker.call(
      () => retry(() => send.send({ to: user.email, subject, text: message }), {
        attempts: 3,
        baseDelayMs: 300,
        maxDelayMs: 2000,
        isRetryable: emailRetryable,
      }),
      emailRetryable, // auth/permanent errors fail fast anyway — don't trip on them
    );
  } catch (e) {
    console.error("[email] failed to send password reset:", e instanceof Error ? e.message : e);
  }
}

/**
 * Send a quotation by email.
 * Returns the created EmailRecord (status PENDING → SENT on success).
 * Requires SMTP credentials or a Resend API key — else ApiError 503.
 */
export async function sendQuoteEmail(
  ownerId: string,
  quotationId: string,
  opts: { to?: string; subject?: string; message?: string } = {},
) {
  const send = transport();
  if (!send) throw new ApiError("Email sending is not configured for this instance.", 503);

  const quote = await getQuoteForOwner(ownerId, quotationId);
  if (quote.aiWarningsJson) {
    throw new ApiError("This quotation contains AI-drafted content that has not been reviewed. Review it before sending.", 409);
  }
  const businessId = await tenantId(ownerId);

  const business = await db.business.findFirst({
    where: { id: businessId },
    select: {
      name: true,
      email: true,
      settings: { select: { defaultEmailSubject: true, defaultEmailMessage: true } },
    },
  });
  if (!business) throw new ApiError("No business profile found", 404);

  const to = opts.to?.trim() || quote.client?.email?.trim() || "";
  if (!to) throw new ApiError("No recipient email address — add one to the client profile.", 400);

  const vars = {
    QUOTE_NUMBER: quote.quoteNumber,
    CLIENT_NAME: quote.client?.companyName || quote.client?.name || "there",
    BUSINESS_NAME: business.name,
  };
  const subject = fillTemplate(opts.subject?.trim() || business.settings?.defaultEmailSubject || "Your quotation {QUOTE_NUMBER}", vars);
  const message = fillTemplate(
    opts.message?.trim() || business.settings?.defaultEmailMessage || "Dear {CLIENT_NAME},\n\nPlease find attached our quotation {QUOTE_NUMBER} for your consideration.\n\nTo accept this quotation, reply to this email with \"I accept quotation {QUOTE_NUMBER}\".\n\nPlease note you have the right to cancel this contract within 14 days of acceptance. For full details, see the cancellation notice in the attached quotation.\n\nIf you have any questions, please do not hesitate to contact us.\n\nKind regards,\n{BUSINESS_NAME}\n\nSite photos are attached separately where available.",
    vars,
  );

  const record = await db.emailRecord.create({
    data: {
      businessId,
      quotationId: quote.id,
      to,
      subject,
      body: message,
      provider: send.name,
      status: "PENDING",
    },
  });

  try {
    const pdf = await renderQuotePdf(ownerId, quotationId);

    const photos = await db.attachment.findMany({
      where: { quotationId: quote.id, kind: "QUOTATION_PHOTO" },
      select: { storagePath: true, filename: true },
      orderBy: { sortOrder: "asc" },
    });
    const photoAttachments: EmailAttachment[] = [];
    for (const photo of photos) {
      if (!photo.storagePath) continue;
      const content = await readAttachmentFile(photo.storagePath);
      photoAttachments.push({ filename: photo.filename, content });
    }

    const sent = await emailBreaker.call(
      () => retry(() => send.send({
        to,
        subject,
        text: message,
        attachments: [
          { filename: `${quote.quoteNumber}.pdf`, content: pdf },
          ...photoAttachments,
        ],
      }), {
        attempts: 3,
        baseDelayMs: 300,
        maxDelayMs: 2000,
        isRetryable: emailRetryable,
      }),
      emailRetryable,
    );

    const updated = await db.emailRecord.update({
      where: { id: record.id },
      data: {
        status: "SENT",
        sentAt: new Date(),
        providerMessageId: sent.providerMessageId,
      },
    });
    return { record: updated };
  } catch (e) {
    await db.emailRecord.update({
      where: { id: record.id },
      data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Unknown send error" },
    });
    throw new ApiError(emailFailureMessage(e), 502);
  }
}

/**
 * Send an invoice by email.
 * Returns the created EmailRecord (status PENDING → SENT on success).
 * Requires SMTP credentials or a Resend API key — else ApiError 503.
 * `isChaser` respects the client's PECR email-chaser opt-out.
 */
export async function sendInvoiceEmail(
  ownerId: string,
  invoiceId: string,
  opts: { to?: string; subject?: string; message?: string; isChaser?: boolean } = {},
) {
  const send = transport();
  if (!send) throw new ApiError("Email sending is not configured for this instance.", 503);

  const invoice = await getInvoiceForOwner(ownerId, invoiceId);
  if (invoice.aiWarningsJson) {
    throw new ApiError("This invoice contains AI-drafted content that has not been reviewed. Review it before sending.", 409);
  }
  const businessId = await invoiceTenantId(ownerId);

  if (opts.isChaser && invoice.clientId) {
    const client = await db.client.findFirst({ where: { id: invoice.clientId, businessId }, select: { emailChaserOptOut: true } });
    if (client?.emailChaserOptOut) {
      throw new ApiError("This client has opted out of payment chaser emails.", 409);
    }
  }

  const business = await db.business.findFirst({
    where: { id: businessId },
    select: {
      name: true,
      email: true,
      settings: {
        select: {
          bankAccountName: true,
          bankSortCode: true,
          bankAccountNumber: true,
          bankName: true,
        },
      },
    },
  });
  if (!business) throw new ApiError("No business profile found", 404);

  const to = opts.to?.trim() || invoice.client?.email?.trim() || "";
  if (!to) throw new ApiError("No recipient email address — add one to the client profile.", 400);

  const dueDateFormatted = invoice.dueAt
    ? new Date(invoice.dueAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    : "";

  const bankLines: string[] = [];
  if (business.settings?.bankName) bankLines.push(`Bank: ${business.settings.bankName}`);
  if (business.settings?.bankSortCode) bankLines.push(`Sort code: ${business.settings.bankSortCode}`);
  if (business.settings?.bankAccountNumber) bankLines.push(`Account number: ${business.settings.bankAccountNumber}`);
  if (business.settings?.bankAccountName) bankLines.push(`Account name: ${business.settings.bankAccountName}`);
  const bankDetails = bankLines.length > 0 ? `\n\nPayment details:\n${bankLines.join("\n")}` : "";

  const vars = {
    INVOICE_NUMBER: invoice.invoiceNumber,
    AMOUNT: formatPenceAsGBP(invoice.outstandingPence),
    DUE_DATE: dueDateFormatted,
    CLIENT_NAME: invoice.client?.companyName || invoice.client?.name || "there",
    BUSINESS_NAME: business.name,
  };
  const isCreditNote = invoice.type === "CREDIT_NOTE";
  const docLabel = isCreditNote ? "credit note" : "invoice";
  const subject = fillTemplate(opts.subject?.trim() || `${docLabel.charAt(0).toUpperCase() + docLabel.slice(1)} ${invoice.invoiceNumber}`, vars);
  const message = fillTemplate(
    opts.message?.trim() || `Dear {CLIENT_NAME},\n\nPlease find attached our ${docLabel} {INVOICE_NUMBER} for {AMOUNT}${dueDateFormatted ? `, due on {DUE_DATE}` : ""}.${bankDetails}\n\nKind regards,\n{BUSINESS_NAME}`,
    vars,
  );

  const record = await db.emailRecord.create({
    data: {
      businessId,
      invoiceId: invoice.id,
      to,
      subject,
      body: message,
      provider: send.name,
      status: "PENDING",
    },
  });

  try {
    const pdf = await renderInvoicePdf(ownerId, invoiceId);
    const sent = await emailBreaker.call(
      () => retry(() => send.send({
        to,
        subject,
        text: message,
        attachments: [{ filename: `${invoice.invoiceNumber}.pdf`, content: pdf }],
      }), {
        attempts: 3,
        baseDelayMs: 300,
        maxDelayMs: 2000,
        isRetryable: emailRetryable,
      }),
      emailRetryable,
    );

    const updated = await db.emailRecord.update({
      where: { id: record.id },
      data: {
        status: "SENT",
        sentAt: new Date(),
        providerMessageId: sent.providerMessageId,
      },
    });
    return { record: updated };
  } catch (e) {
    await db.emailRecord.update({
      where: { id: record.id },
      data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Unknown send error" },
    });
    throw new ApiError(emailFailureMessage(e), 502);
  }
}

/**
 * Apply a delivery-status update pushed from a provider webhook.
 * Only mutates when the status is a forward transition and the secret matches.
 * BOUNCED/FAILED are terminal; DELIVERED/OPENED never regress an already-OPENED
 * record. Duplicate or backward webhooks no-op (idempotent) instead of erroring,
 * so provider retries don't loop.
 *
 * Returns a redacted projection ({ id, status }) — never the recipient/subject/
 * body of another tenant's email.
 */
export async function handleEmailWebhook(input: { secret: string; messageId: string; status: string; error?: string | null; provider?: string }): Promise<{ id: string; status: string }> {
  if (!env.webhookSecret) throw new ApiError("Unauthorized", 401);
  if (!secretsEqual(input.secret, env.webhookSecret)) throw new ApiError("Unauthorized", 401);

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
  if (terminal) return { id: record.id, status: record.status }; // terminal states are final — never regress
  if (status === "OPENED" && current === "OPENED") return { id: record.id, status: record.status }; // already opened
  if (status === "DELIVERED" && (current === "OPENED" || current === "DELIVERED")) return { id: record.id, status: record.status };

  const data: { status: "DELIVERED" | "OPENED" | "BOUNCED" | "FAILED"; deliveredAt?: Date; openedAt?: Date; error?: string } = { status: status as "DELIVERED" | "OPENED" | "BOUNCED" | "FAILED" };
  if (status === "DELIVERED") data.deliveredAt = new Date();
  if (status === "OPENED") data.openedAt = new Date();
  if ((status === "BOUNCED" || status === "FAILED") && input.error) data.error = input.error.slice(0, 500);

  const updated = await db.emailRecord.update({ where: { id: record.id }, data });
  return { id: updated.id, status: updated.status };
}

/** Constant-time comparison for shared secrets. */
export function secretsEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

// ---------------------------------------------------------------------------
// Quote acceptance / decline notification emails (sent to business owner)
// ---------------------------------------------------------------------------

/** Send a notification to the business owner when a customer accepts their quote. */
export async function sendQuoteAcceptedNotification(
  businessId: string,
  quoteNumber: string,
  acceptedByName: string,
) {
  const send = transport();
  if (!send) return; // silently skip if email not configured

  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true, email: true },
  });
  if (!business?.email) return;

  const to = business.email;
  const subject = `Quotation ${quoteNumber} has been accepted by ${acceptedByName}`;
  const message = `Hi ${business.name},\n\nYour quotation ${quoteNumber} has been accepted by ${acceptedByName}.\n\nYou can now proceed with the work or convert this quotation to an invoice.\n\nKind regards,\nQuotation Master`;

  try {
    const record = await db.emailRecord.create({
      data: {
        businessId,
        to,
        subject,
        body: message,
        provider: send.name,
        status: "PENDING",
      },
    });
    const sent = await emailBreaker.call(
      () => retry(() => send.send({ to, subject, text: message }), {
        attempts: 3,
        baseDelayMs: 300,
        maxDelayMs: 2000,
        isRetryable: emailRetryable,
      }),
      emailRetryable,
    );
    await db.emailRecord.update({
      where: { id: record.id },
      data: { status: "SENT", sentAt: new Date(), providerMessageId: sent.providerMessageId },
    });
  } catch (e) {
    console.error("[email] failed to send quote accepted notification:", e instanceof Error ? e.message : e);
  }
}

/** Send a notification to the business owner when a customer declines their quote. */
export async function sendQuoteDeclinedNotification(
  businessId: string,
  quoteNumber: string,
  reason: string | null,
) {
  const send = transport();
  if (!send) return;

  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true, email: true },
  });
  if (!business?.email) return;

  const to = business.email;
  const reasonLine = reason ? `\n\nReason provided: ${reason}` : "";
  const subject = `Quotation ${quoteNumber} has been declined`;
  const message = `Hi ${business.name},\n\nYour quotation ${quoteNumber} has been declined.${reasonLine}\n\nKind regards,\nQuotation Master`;

  try {
    const record = await db.emailRecord.create({
      data: {
        businessId,
        to,
        subject,
        body: message,
        provider: send.name,
        status: "PENDING",
      },
    });
    const sent = await emailBreaker.call(
      () => retry(() => send.send({ to, subject, text: message }), {
        attempts: 3,
        baseDelayMs: 300,
        maxDelayMs: 2000,
        isRetryable: emailRetryable,
      }),
      emailRetryable,
    );
    await db.emailRecord.update({
      where: { id: record.id },
      data: { status: "SENT", sentAt: new Date(), providerMessageId: sent.providerMessageId },
    });
  } catch (e) {
    console.error("[email] failed to send quote declined notification:", e instanceof Error ? e.message : e);
  }
}

// ---------------------------------------------------------------------------
// Signed quotation email (sent to business owner with signed PDF attached)
// ---------------------------------------------------------------------------

/** Send a notification to the business owner with the signed PDF attached. */
export async function sendSignedQuoteEmail(
  businessId: string,
  quoteNumber: string,
  signedByName: string,
  signedPdfBuffer: Buffer,
) {
  const send = transport();
  if (!send) return;

  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true, email: true },
  });
  if (!business?.email) return;

  const to = business.email;
  const subject = `Quotation ${quoteNumber} has been signed and accepted by ${signedByName}`;
  const message = `Hi ${business.name},\n\nYour quotation ${quoteNumber} has been digitally signed and accepted by ${signedByName}.\n\nThe signed PDF is attached to this email for your records.\n\nYou can now proceed with the work or convert this quotation to an invoice.\n\nKind regards,\nQuotation Master`;

  try {
    const record = await db.emailRecord.create({
      data: {
        businessId,
        to,
        subject,
        body: message,
        provider: send.name,
        status: "PENDING",
      },
    });
    const sent = await emailBreaker.call(
      () =>
        retry(
          () =>
            send.send({
              to,
              subject,
              text: message,
              attachments: [{ filename: `${quoteNumber}_signed.pdf`, content: signedPdfBuffer }],
            }),
          { attempts: 3, baseDelayMs: 300, maxDelayMs: 2000, isRetryable: emailRetryable },
        ),
      emailRetryable,
    );
    await db.emailRecord.update({
      where: { id: record.id },
      data: { status: "SENT", sentAt: new Date(), providerMessageId: sent.providerMessageId },
    });
  } catch (e) {
    console.error("[email] failed to send signed quote email:", e instanceof Error ? e.message : e);
  }
}

// ---------------------------------------------------------------------------
// Payment receipt email (sent to client when payment is recorded)
// ---------------------------------------------------------------------------

/** Send a payment receipt to the client. Fire-and-forget: never throws. */
export async function sendPaymentReceipt(
  businessId: string,
  invoice: { invoiceNumber: string; grandTotalPence: bigint | number; client?: { email: string | null; name: string; companyName: string | null } | null },
  payment: { amountPence: number; paymentRef: string; method?: string | null; reference?: string | null },
) {
  const send = transport();
  if (!send) return;

  if (!invoice.client?.email) return;

  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true },
  });
  if (!business) return;

  const to = invoice.client.email;
  const amount = formatPenceAsGBP(payment.amountPence);
  const methodLine = payment.method ? ` via ${payment.method}` : "";
  const refLine = payment.reference ? ` (ref: ${payment.reference})` : "";
  const subject = `Payment received — ${invoice.invoiceNumber}`;
  const message = [
    `Dear ${invoice.client.companyName || invoice.client.name},`,
    "",
    `Thank you. We have received your payment of ${amount} for invoice ${invoice.invoiceNumber}${methodLine}${refLine}.`,
    "",
    `Payment reference: ${payment.paymentRef}`,
    "",
    "Kind regards,",
    business.name,
  ].join("\n");

  try {
    const record = await db.emailRecord.create({
      data: {
        businessId,
        to,
        subject,
        body: message,
        provider: send.name,
        status: "PENDING",
      },
    });
    const sent = await emailBreaker.call(
      () => retry(() => send.send({ to, subject, text: message }), {
        attempts: 3,
        baseDelayMs: 300,
        maxDelayMs: 2000,
        isRetryable: emailRetryable,
      }),
      emailRetryable,
    );
    await db.emailRecord.update({
      where: { id: record.id },
      data: { status: "SENT", sentAt: new Date(), providerMessageId: sent.providerMessageId },
    });
  } catch (e) {
    console.error("[email] failed to send payment receipt:", e instanceof Error ? e.message : e);
  }
}

// ---------------------------------------------------------------------------
// Quote accepted confirmation email (sent to client on owner-initiated acceptance)
// ---------------------------------------------------------------------------

/** Send a confirmation to the client when the business owner marks a quote as accepted. */
export async function sendQuoteAcceptedConfirmation(
  businessId: string,
  quoteNumber: string,
  clientEmail: string,
  clientName: string,
  grandTotalPence: number | null,
) {
  const send = transport();
  if (!send) return;

  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true },
  });
  if (!business) return;

  const to = clientEmail;
  const amount = grandTotalPence !== null ? formatPenceAsGBP(grandTotalPence) : "";
  const subject = `Quotation ${quoteNumber} accepted`;
  const message = [
    `Dear ${clientName},`,
    "",
    `Thank you for accepting quotation ${quoteNumber}${amount ? ` for ${amount}` : ""}.`,
    "",
    "Next steps:",
    "- We will be in touch shortly to arrange a start date.",
    "- If you have any questions in the meantime, please reply to this email.",
    "",
    "We look forward to working with you.",
    "",
    "Kind regards,",
    business.name,
  ].join("\n");

  try {
    const record = await db.emailRecord.create({
      data: {
        businessId,
        to,
        subject,
        body: message,
        provider: send.name,
        status: "PENDING",
      },
    });
    const sent = await emailBreaker.call(
      () => retry(() => send.send({ to, subject, text: message }), {
        attempts: 3,
        baseDelayMs: 300,
        maxDelayMs: 2000,
        isRetryable: emailRetryable,
      }),
      emailRetryable,
    );
    await db.emailRecord.update({
      where: { id: record.id },
      data: { status: "SENT", sentAt: new Date(), providerMessageId: sent.providerMessageId },
    });
  } catch (e) {
    console.error("[email] failed to send quote accepted confirmation:", e instanceof Error ? e.message : e);
  }
}

// ---------------------------------------------------------------------------
// Pre-due payment reminder email (sent to client before invoice due date)
// ---------------------------------------------------------------------------

/** Send a pre-due reminder to the client. Fire-and-forget: never throws. */
export async function sendPreDueReminder(
  businessId: string,
  invoice: { invoiceNumber: string; grandTotalPence: bigint | number; dueAt: Date | null; client?: { email: string | null; name: string; companyName: string | null } | null },
) {
  const send = transport();
  if (!send) return;
  if (!invoice.client?.email) return;
  if (!invoice.dueAt) return;

  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true },
  });
  if (!business) return;

  const to = invoice.client.email;
  const amount = formatPenceAsGBP(Number(invoice.grandTotalPence));
  const dueDate = invoice.dueAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const subject = `Reminder: ${invoice.invoiceNumber} due on ${dueDate}`;
  const message = [
    `Dear ${invoice.client.companyName || invoice.client.name},`,
    "",
    `This is a friendly reminder that invoice ${invoice.invoiceNumber} for ${amount} is due on ${dueDate}.`,
    "",
    "Please arrange payment at your earliest convenience.",
    "",
    "Kind regards,",
    business.name,
  ].join("\n");

  try {
    const record = await db.emailRecord.create({
      data: {
        businessId,
        to,
        subject,
        body: message,
        provider: send.name,
        status: "PENDING",
      },
    });
    const sent = await emailBreaker.call(
      () => retry(() => send.send({ to, subject, text: message }), {
        attempts: 3,
        baseDelayMs: 300,
        maxDelayMs: 2000,
        isRetryable: emailRetryable,
      }),
      emailRetryable,
    );
    await db.emailRecord.update({
      where: { id: record.id },
      data: { status: "SENT", sentAt: new Date(), providerMessageId: sent.providerMessageId },
    });
  } catch (e) {
    console.error("[email] failed to send pre-due reminder:", e instanceof Error ? e.message : e);
  }
}

// ---------------------------------------------------------------------------
// Quote follow-up email (sent to client on manual follow-up)
// ---------------------------------------------------------------------------

/** Send a follow-up email for a sent quotation. Returns the created EmailRecord. */
export async function sendQuoteFollowUp(
  ownerId: string,
  quotationId: string,
  opts: { to?: string; message?: string } = {},
) {
  const send = transport();
  if (!send) throw new ApiError("Email sending is not configured for this instance.", 503);

  const quote = await getQuoteForOwner(ownerId, quotationId);
  if (quote.status !== "SENT") throw new ApiError("Follow-up can only be sent for quotations with SENT status.", 409);

  const businessId = await tenantId(ownerId);
  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true, email: true },
  });
  if (!business) throw new ApiError("No business profile found", 404);

  const to = opts.to?.trim() || quote.client?.email?.trim() || "";
  if (!to) throw new ApiError("No recipient email address — add one to the client profile.", 400);

  const sentDate = quote.sentAt
    ? new Date(quote.sentAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    : "";

  const vars = {
    QUOTE_NUMBER: quote.quoteNumber,
    CLIENT_NAME: quote.client?.companyName || quote.client?.name || "there",
    BUSINESS_NAME: business.name,
    SENT_DATE: sentDate,
  };
  const subject = `Following up on quotation ${quote.quoteNumber}`;
  const message = fillTemplate(
    opts.message?.trim() || `Dear {CLIENT_NAME},\n\nI hope you are well.\n\nI am following up on quotation {QUOTE_NUMBER} which was sent to you${sentDate ? ` on {SENT_DATE}` : ""}. Please let us know if you have any questions or would like to proceed.\n\nKind regards,\n{BUSINESS_NAME}`,
    vars,
  );

  const record = await db.emailRecord.create({
    data: {
      businessId,
      quotationId: quote.id,
      to,
      subject,
      body: message,
      provider: send.name,
      status: "PENDING",
    },
  });

  try {
    const sent = await emailBreaker.call(
      () => retry(() => send.send({ to, subject, text: message }), {
        attempts: 3,
        baseDelayMs: 300,
        maxDelayMs: 2000,
        isRetryable: emailRetryable,
      }),
      emailRetryable,
    );

    const updated = await db.emailRecord.update({
      where: { id: record.id },
      data: {
        status: "SENT",
        sentAt: new Date(),
        providerMessageId: sent.providerMessageId,
      },
    });
    return { record: updated };
  } catch (e) {
    await db.emailRecord.update({
      where: { id: record.id },
      data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Unknown send error" },
    });
    throw new ApiError(emailFailureMessage(e), 502);
  }
}
