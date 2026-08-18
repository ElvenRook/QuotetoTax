import nodemailer, { type Transporter } from "nodemailer";
import { timingSafeEqual } from "crypto";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { env, isEmailConfigured } from "@/lib/env";
import { retry } from "@/lib/retry";
import { getQuoteForOwner, tenantId } from "@/server/quotations";
import { getInvoiceForOwner, tenantId as invoiceTenantId } from "@/server/invoices";
import { renderQuotePdf, renderInvoicePdf } from "@/server/pdf";
import { formatPenceAsGBP } from "@/lib/money";

let cached: Transporter | null = null;

function transporter(): Transporter | null {
  if (!isEmailConfigured()) return null;
  if (cached) return cached;
  cached = nodemailer.createTransport({
    host: env.emailHost,
    port: env.emailPort,
    secure: env.emailPort === 465,
    auth: { user: env.emailUser, pass: env.emailPass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 30_000,
  });
  return cached;
}

/** Transient SMTP failures worth one retry: network/socket errors or 4xx server replies (421/450/451/452). Auth (5xx) and permanent errors are not retried. */
function smtpRetryable(e: unknown): boolean {
  if (!(e instanceof Error)) return true;
  const code = (e as { code?: string }).code;
  if (typeof code === "string" && ["ECONNECTION", "ECONNREFUSED", "ETIMEDOUT", "ESOCKET", "ECONNRESET", "EDNS"].includes(code)) {
    return true;
  }
  const responseCode = (e as { responseCode?: number }).responseCode;
  return typeof responseCode === "number" && responseCode >= 400 && responseCode < 500;
}

function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{([A-Z_]+)\}/g, (m, key: string) => vars[key] ?? m);
}

/**
 * Send a password-reset link (Better Auth `sendResetPassword`).
 * Best-effort: never throws — Better Auth treats a throw as a 500 and we don't
 * want a broken reset request to leak whether an account exists.
 */
export async function sendPasswordResetEmail(user: { email: string; name?: string }, token: string): Promise<void> {
  const send = transporter();
  if (!send) {
    console.error("[email] reset-password skipped: email not configured");
    return;
  }
  try {
    const from = env.emailFrom || env.emailUser;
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
    await retry(() => send.sendMail({ from, to: user.email, subject, text: message }), {
      attempts: 3,
      baseDelayMs: 300,
      maxDelayMs: 2000,
      isRetryable: smtpRetryable,
    });
  } catch (e) {
    console.error("[email] failed to send password reset:", e instanceof Error ? e.message : e);
  }
}

/**
 * Send a quotation by email.
 * Returns the created EmailRecord (status PENDING → SENT on success).
 * Requires Gmail SMTP credentials (EMAIL_USER / EMAIL_PASS) — else ApiError 503.
 */
export async function sendQuoteEmail(
  ownerId: string,
  quotationId: string,
  opts: { to?: string; subject?: string; message?: string } = {},
) {
  const send = transporter();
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
    opts.message?.trim() || business.settings?.defaultEmailMessage || "Dear {CLIENT_NAME}, please find attached our quotation.",
    vars,
  );
  const from = env.emailFrom || env.emailUser;

  const record = await db.emailRecord.create({
    data: {
      businessId,
      quotationId: quote.id,
      to,
      subject,
      body: message,
      provider: "smtp",
      status: "PENDING",
    },
  });

  try {
    const pdf = await renderQuotePdf(ownerId, quotationId);
    const sent = await retry(() => send.sendMail({
      from,
      to,
      subject,
      text: message,
      attachments: [{ filename: `${quote.quoteNumber}.pdf`, content: pdf }],
    }), {
      attempts: 3,
      baseDelayMs: 300,
      maxDelayMs: 2000,
      isRetryable: smtpRetryable,
    });

    const updated = await db.emailRecord.update({
      where: { id: record.id },
      data: {
        status: "SENT",
        sentAt: new Date(),
        providerMessageId: sent.messageId ?? null,
      },
    });
    return { record: updated };
  } catch (e) {
    await db.emailRecord.update({
      where: { id: record.id },
      data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Unknown SMTP error" },
    });
    throw new ApiError("Failed to send email. Check SMTP credentials and recipient address.", 502);
  }
}

/**
 * Send an invoice by email.
 * Returns the created EmailRecord (status PENDING → SENT on success).
 * Requires Gmail SMTP credentials (EMAIL_USER / EMAIL_PASS) — else ApiError 503.
 * `isChaser` respects the client's PECR email-chaser opt-out.
 */
export async function sendInvoiceEmail(
  ownerId: string,
  invoiceId: string,
  opts: { to?: string; subject?: string; message?: string; isChaser?: boolean } = {},
) {
  const send = transporter();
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
    select: { name: true, email: true },
  });
  if (!business) throw new ApiError("No business profile found", 404);

  const to = opts.to?.trim() || invoice.client?.email?.trim() || "";
  if (!to) throw new ApiError("No recipient email address — add one to the client profile.", 400);

  const vars = {
    INVOICE_NUMBER: invoice.invoiceNumber,
    AMOUNT: formatPenceAsGBP(invoice.outstandingPence),
    CLIENT_NAME: invoice.client?.companyName || invoice.client?.name || "there",
    BUSINESS_NAME: business.name,
  };
  const subject = fillTemplate(opts.subject?.trim() || `Invoice ${invoice.invoiceNumber}`, vars);
  const message = fillTemplate(
    opts.message?.trim() || `Dear {CLIENT_NAME},\n\nPlease find attached our invoice {INVOICE_NUMBER}.\n\nKind regards,\n{BUSINESS_NAME}`,
    vars,
  );
  const from = env.emailFrom || env.emailUser;

  const record = await db.emailRecord.create({
    data: {
      businessId,
      invoiceId: invoice.id,
      to,
      subject,
      body: message,
      provider: "smtp",
      status: "PENDING",
    },
  });

  try {
    const pdf = await renderInvoicePdf(ownerId, invoiceId);
    const sent = await retry(() => send.sendMail({
      from,
      to,
      subject,
      text: message,
      attachments: [{ filename: `${invoice.invoiceNumber}.pdf`, content: pdf }],
    }), {
      attempts: 3,
      baseDelayMs: 300,
      maxDelayMs: 2000,
      isRetryable: smtpRetryable,
    });

    const updated = await db.emailRecord.update({
      where: { id: record.id },
      data: {
        status: "SENT",
        sentAt: new Date(),
        providerMessageId: sent.messageId ?? null,
      },
    });
    return { record: updated };
  } catch (e) {
    await db.emailRecord.update({
      where: { id: record.id },
      data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Unknown SMTP error" },
    });
    throw new ApiError("Failed to send email. Check SMTP credentials and recipient address.", 502);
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
export async function handleEmailWebhook(input: { secret: string; messageId: string; status: string; error?: string | null }): Promise<{ id: string; status: string }> {
  if (!env.webhookSecret) throw new ApiError("Unauthorized", 401);
  if (!secretsEqual(input.secret, env.webhookSecret)) throw new ApiError("Unauthorized", 401);

  const record = await db.emailRecord.findFirst({ where: { providerMessageId: input.messageId } });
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
