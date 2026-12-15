import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { retry } from "@/lib/retry";
import { getQuoteForOwner } from "@/server/quotations";
import { getInvoiceForOwner } from "@/server/invoices";
import { renderQuotePdf, renderInvoicePdf } from "@/server/pdf";
import { readAttachmentFile } from "@/server/storage";
import { formatPenceAsGBP } from "@/lib/money";
import {
  type EmailAttachment,
  getTransport,
  getTransportForBusiness,
  textToHtml,
  withCopyrightFooterPayload,
  emailBreaker,
  emailFailureMessage,
  emailRetryable,
  smtpFailureMessage,
} from "@/server/email-transport";
import { appendSentCopy } from "@/server/email-imap";
import {
  emailNotConfiguredMessage,
  markBusinessEmailError,
  markBusinessEmailVerified,
} from "@/server/email-config";
import { fillTemplate, resolveDocumentEmailCopy, stripHtml } from "@/lib/email-templates";
import { getBankTransferDetails } from "@/server/bank-details";
import { buildInvoicePaymentBlock } from "@/server/email-qr";
import { isHttpUrl, isPubliclyReachableUrl } from "@/lib/url";
import { createShareLink, getOrCreateInvoiceShareLink } from "./shares-core";

// ----------------------------------------------------------------------------
// Shared helper — eliminates 9x duplicated create → send → update pattern
// ----------------------------------------------------------------------------

interface SendAndRecordOpts {
  businessId: string;
  quotationId?: string;
  invoiceId?: string;
  to: string;
  subject: string;
  message: string;
  /** Optional HTML part; plain-text-only senders omit it. */
  html?: string;
  attachments?: EmailAttachment[];
  throwOnFailure?: boolean;
  logLabel?: string;
}

/**
 * Create an EmailRecord (PENDING), send via the configured transport with
 * breaker + retry, then update to SENT or FAILED.
 *
 * When `throwOnFailure` is false (default), errors are logged but not
 * re-thrown — fire-and-forget semantics used by notifications/receipts.
 */
async function sendAndRecord(opts: SendAndRecordOpts & { throwOnFailure: true }): Promise<{ record: { id: string; businessId: string; to: string; status: string; sentAt: Date | null; providerMessageId: string | null; createdAt: Date; updatedAt: Date } }>;
async function sendAndRecord(opts: SendAndRecordOpts & { throwOnFailure?: false }): Promise<{ record: { id: string; businessId: string; to: string; status: string; sentAt: Date | null; providerMessageId: string | null; createdAt: Date; updatedAt: Date } } | null>;
async function sendAndRecord(opts: SendAndRecordOpts): Promise<{ record: { id: string; businessId: string; to: string; status: string; sentAt: Date | null; providerMessageId: string | null; createdAt: Date; updatedAt: Date } } | null> {
  const handle = await getTransportForBusiness(opts.businessId);
  if (!handle) {
    if (opts.throwOnFailure) {
      throw new ApiError(emailNotConfiguredMessage(), 503);
    }
    return null;
  }
  const send = handle.transport;

  const biz = await db.business.findUnique({ where: { id: opts.businessId }, select: { organizationId: true } });

  const record = await db.emailRecord.create({
    data: {
      businessId: opts.businessId,
      organizationId: biz?.organizationId ?? "",
      quotationId: opts.quotationId,
      invoiceId: opts.invoiceId,
      to: opts.to,
      subject: opts.subject,
      body: opts.message,
      provider: send.name,
      status: "PENDING",
    },
  });

  try {
    const sent = await emailBreaker.call(
      () =>
        retry(
          () =>
            send.send({
              to: opts.to,
              subject: opts.subject,
              text: opts.message,
              html: opts.html,
              attachments: opts.attachments,
            }),
          { attempts: 3, baseDelayMs: 300, maxDelayMs: 2000, isRetryable: emailRetryable },
        ),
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

    if (handle.source === "business") {
      await markBusinessEmailVerified(opts.businessId);
    }

    // Optional: keep a copy in the business's own Sent folder. Best-effort —
    // a missing Sent folder must never turn a successful send into an error.
    if (handle.config?.imapSaveSent && handle.config.imapHost && handle.config.imapPass) {
      try {
        const payload = withCopyrightFooterPayload({
          to: opts.to,
          subject: opts.subject,
          text: opts.message,
          html: opts.html,
          attachments: opts.attachments,
        });
        await appendSentCopy(
          {
            host: handle.config.imapHost,
            port: handle.config.imapPort ?? 993,
            secure: handle.config.imapSecure,
            user: handle.config.imapUser ?? handle.config.smtpUser,
            pass: handle.config.imapPass,
          },
          {
            from: handle.config.fromName
              ? `${handle.config.fromName} <${handle.config.fromEmail}>`
              : handle.config.fromEmail,
            replyTo: handle.config.replyTo,
            to: opts.to,
            subject: opts.subject,
            text: payload.text,
            html: payload.html,
            attachments: opts.attachments,
          },
        );
      } catch (e) {
        log("warn", "email.sent_copy_failed", {
          businessId: opts.businessId,
          error: e instanceof Error ? e.message : String(e),
        });
      }
    }

    return { record: updated };
  } catch (e) {
    try {
      await db.emailRecord.update({
        where: { id: record.id },
        data: { status: "FAILED", error: e instanceof Error ? e.message.slice(0, 500) : "Unknown send error" },
      });
    } catch (updateErr) {
      log("error", "email.record_update_failed", { recordId: record.id, error: updateErr instanceof Error ? updateErr.message : String(updateErr) });
    }
    // Surface the last problem in Settings → Email (business accounts only;
    // the env fallback has no row to annotate).
    if (handle.source === "business") {
      await markBusinessEmailError(
        opts.businessId,
        e instanceof Error ? e.message : "Could not send the email.",
      );
    }
    if (opts.throwOnFailure) {
      throw new ApiError(emailFailureMessage(e), 502);
    }
    log("error", "email.send_failed", { label: opts.logLabel ?? "email", error: e instanceof Error ? e.message : String(e) });
    return null;
  }
}

// ----------------------------------------------------------------------------
// Sender functions
// ----------------------------------------------------------------------------

/**
 * Send a plain test email through a business's configured provider (or the
 * instance-wide fallback) to prove it works.
 */
export async function sendTestEmail(
  businessId: string,
  to: string,
): Promise<{ provider: string; source: "business" | "environment" }> {
  const handle = await getTransportForBusiness(businessId);
  if (!handle) throw new ApiError(emailNotConfiguredMessage(), 503);
  const send = handle.transport;
  try {
    await emailBreaker.call(
      () =>
        retry(
          () =>
            send.send({
              to,
              subject: "Test email from QuotetoTax",
              text: "If you can read this, your email provider is configured correctly.",
            }),
          { attempts: 2, baseDelayMs: 300, maxDelayMs: 1000, isRetryable: emailRetryable },
        ),
      emailRetryable,
    );
    if (handle.config?.imapSaveSent && handle.config.imapHost && handle.config.imapPass) {
      try {
        const payload = withCopyrightFooterPayload({
          to,
          subject: "Test email from QuotetoTax",
          text: "If you can read this, your email provider is configured correctly.",
        });
        await appendSentCopy(
          {
            host: handle.config.imapHost,
            port: handle.config.imapPort ?? 993,
            secure: handle.config.imapSecure,
            user: handle.config.imapUser ?? handle.config.smtpUser,
            pass: handle.config.imapPass,
          },
          {
            from: handle.config.fromName
              ? `${handle.config.fromName} <${handle.config.fromEmail}>`
              : handle.config.fromEmail,
            replyTo: handle.config.replyTo,
            to,
            subject: "Test email from QuotetoTax",
            text: payload.text,
            html: payload.html,
          },
        );
      } catch (e) {
        log("warn", "email.test_sent_copy_failed", { error: e instanceof Error ? e.message : String(e) });
      }
    }
    log("info", "email.test_sent", { to, provider: send.name, source: handle.source });
    return { provider: send.name, source: handle.source };
  } catch (e) {
    log("error", "email.test_send_failed", {
      to,
      provider: send.name,
      error: e instanceof Error ? e.message : String(e),
      code: (e as { code?: string })?.code,
    });
    // Surface the real rejection (bad App Password, unknown host, timeout…)
    // instead of the generic 500 handleApiError gives a raw transport error,
    // and record it so Settings → Email shows "Last problem".
    const message = send.name === "smtp" ? smtpFailureMessage(e) : emailFailureMessage(e);
    if (handle.source === "business") await markBusinessEmailError(businessId, message);
    throw new ApiError(message, 502);
  }
}

/**
 * Send a password-reset link (Better Auth `sendResetPassword`).
 * When no email transport is configured, silently skips (no account-leak risk).
 * When transport exists but sending fails, throws so Better Auth returns an
 * error to the client — the user sees "Could not send a reset email" instead
 * of a false "Check your email" when the SMTP connection is broken.
 */
export async function sendPasswordResetEmail(user: { email: string; name?: string }, token: string): Promise<void> {
  const send = getTransport();
  if (!send) {
    log("warn", "email.reset_password_skipped", { reason: "email not configured" });
    throw new ApiError("Password reset emails are not configured on this instance.", 503);
  }
const resetUrl = `${env.appUrl}/auth/reset-password?token=${encodeURIComponent(token)}`;
   const subject = "Reset your QuotetoTax password";
   const message = [
     `Hi ${user.name || "there"},`,
     "",
     "We received a request to reset the password for your QuotetoTax account.",
     "",
     "Click the link below to choose a new password. It expires in 1 hour.",
     "",
     resetUrl,
     "",
     "If you didn't ask for this, you can safely ignore this email — your password won't change.",
   ].join("\n");
  try {
    await emailBreaker.call(
      () => retry(() => send.send({ to: user.email, subject, text: message }), {
        attempts: 3,
        baseDelayMs: 300,
        maxDelayMs: 2000,
        isRetryable: emailRetryable,
      }),
      emailRetryable,
    );
  } catch (e) {
    log("error", "email.reset_password_send_failed", {
      to: user.email,
      provider: send.name,
      error: e instanceof Error ? e.message : String(e),
    });
    throw e;
  }
}

/**
 * Send a verification email after sign-up (Better Auth `emailVerification` callback).
 * Contains a clickable link that sets emailVerified = true.
 */
export async function sendVerificationEmail(user: { email: string; name?: string }, url: string, _token: string): Promise<void> {
  const send = getTransport();
  if (!send) {
    log("warn", "email.verification_skipped", { reason: "email not configured" });
    throw new ApiError("Email verification is not configured on this instance.", 503);
  }
const subject = "Verify your QuotetoTax email address";
   const message = [
     `Hi ${user.name || "there"},`,
     "",
     "Thanks for signing up for QuotetoTax. Please verify your email address by clicking the link below:",
     "",
     url,
     "",
     "This link expires in 1 hour.",
     "",
     "If you didn't create an account, you can safely ignore this email.",
   ].join("\n");
  try {
    await emailBreaker.call(
      () => retry(() => send.send({ to: user.email, subject, text: message }), {
        attempts: 3,
        baseDelayMs: 300,
        maxDelayMs: 2000,
        isRetryable: emailRetryable,
      }),
      emailRetryable,
    );
  } catch (e) {
    log("error", "email.verification_send_failed", {
      to: user.email,
      provider: send.name,
      error: e instanceof Error ? e.message : String(e),
    });
    throw e;
  }
}

/**
 * Quiet "you already have an account" notice (Better Auth `onExistingUserSignUp`).
 * Only the mailbox owner sees this — the HTTP sign-up response stays generic
 * so account existence is never revealed to the client.
 * No-ops when email is not configured (same as login notifications).
 */
export async function sendAccountExistsEmail(user: { email: string; name?: string | null }): Promise<void> {
  const send = getTransport();
  if (!send) {
    log("warn", "email.account_exists_skipped", { reason: "email not configured" });
    return;
  }
  const signinUrl = `${env.appUrl}/auth/signin`;
  const resetUrl = `${env.appUrl}/auth/forgot-password`;
  const subject = "You already have a QuotetoTax account";
  const message = [
    `Hi ${user.name || "there"},`,
    "",
    "Someone — hopefully you — tried to create a QuotetoTax account with this",
    "email address, but an account already exists.",
    "",
    "Sign in:",
    signinUrl,
    "",
    "Forgot your password?",
    resetUrl,
    "",
    "If you didn't try to sign up, you can safely ignore this email.",
  ].join("\n");
  try {
    await emailBreaker.call(
      () =>
        retry(() => send.send({ to: user.email, subject, text: message }), {
          attempts: 3,
          baseDelayMs: 300,
          maxDelayMs: 2000,
          isRetryable: emailRetryable,
        }),
      emailRetryable,
    );
    log("info", "email.account_exists_sent", { provider: send.name });
  } catch (e) {
    // Never surface to the client — Better Auth already returned a generic 200.
    log("error", "email.account_exists_send_failed", {
      provider: send.name,
      error: e instanceof Error ? e.message : String(e),
    });
    throw e;
  }
}

/**
 * Side-effect email for an existing account hitting sign-up (Better Auth
 * `onExistingUserSignUp`). Unverified → resend verification; verified →
 * quiet account-exists notice. The HTTP response is unchanged either way.
 */
export async function handleExistingSignUpEmails(user: {
  id: string;
  email: string;
  name?: string | null;
  emailVerified: boolean;
}): Promise<void> {
  if (!user.emailVerified) {
    const { createEmailVerificationToken } = await import("better-auth/api");
    const token = await createEmailVerificationToken(env.authSecret, user.email, undefined, 3600);
    const callbackURL = encodeURIComponent("/dashboard");
    const url = `${env.appUrl}/api/auth/verify-email?token=${token}&callbackURL=${callbackURL}`;
    await sendVerificationEmail({ email: user.email, name: user.name ?? undefined }, url, token);
    log("info", "email.verification_sent_on_existing_signup", { userId: user.id });
    return;
  }
  await sendAccountExistsEmail(user);
}

/**
 * Send a quotation by email.
 * Returns the created EmailRecord (status PENDING → SENT on success).
 * Requires SMTP credentials or a Resend API key — else ApiError 503.
 */
export async function sendQuoteEmail(
  ownerId: string,
  businessId: string,
  quotationId: string,
  opts: { to?: string; subject?: string; message?: string } = {},
) {
  const quote = await getQuoteForOwner(ownerId, businessId, quotationId);
  const send = await getTransportForBusiness(businessId);
  if (!send) throw new ApiError(emailNotConfiguredMessage(), 503);
  if (quote.aiWarningsJson) {
    throw new ApiError("This quotation contains AI-drafted content that has not been reviewed. Review it before sending.", 409);
  }
  const unconfirmedAiItems = quote.lineItems.filter((li) => li.isAiSuggested && !li.isConfirmed);
  if (unconfirmedAiItems.length > 0) {
    throw new ApiError(
      `This quotation has ${unconfirmedAiItems.length} AI-suggested line item${unconfirmedAiItems.length === 1 ? "" : "s"} that ${unconfirmedAiItems.length === 1 ? "has" : "have"} not been reviewed. Confirm or remove them before sending.`,
      409,
    );
  }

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

  // Create a share link so the client can sign & accept online
  let signUrl = "";
  try {
    const share = await createShareLink(businessId, { quotationId: quote.id });
    signUrl = `${share.url}#sign`;
  } catch (e) {
    log("warn", "email.quote_share_link_failed", { quotationId: quote.id, error: e instanceof Error ? e.message : String(e) });
  }
  const varsWithSign = { ...vars, SIGN_URL: signUrl };

  const subject = stripHtml(fillTemplate(opts.subject?.trim() || business.settings?.defaultEmailSubject || "Your quotation {QUOTE_NUMBER}", varsWithSign));
  const message = fillTemplate(
    opts.message?.trim() || business.settings?.defaultEmailMessage || "Dear {CLIENT_NAME},\n\nPlease find attached our quotation {QUOTE_NUMBER} for your consideration.\n\nTo accept this quotation, reply to this email with \"I accept quotation {QUOTE_NUMBER}\".\n\nPlease note you have the right to cancel this contract within 14 days of acceptance. For full details, see the cancellation notice in the attached quotation.\n\nIf you have any questions, please do not hesitate to contact us.\n\nKind regards,\n{BUSINESS_NAME}\n\nSite photos are attached separately where available.",
    varsWithSign,
  );

  const pdf = await renderQuotePdf(ownerId, businessId, quotationId);

  const photos = await db.attachment.findMany({
    where: { quotationId: quote.id, kind: "QUOTATION_PHOTO" },
    select: { storagePath: true, filename: true },
    orderBy: { sortOrder: "asc" },
  });
  const photoAttachments: EmailAttachment[] = [];
  for (const photo of photos) {
    if (!photo.storagePath) continue;
    try {
      const content = await readAttachmentFile(photo.storagePath);
      photoAttachments.push({ filename: photo.filename, content });
    } catch (e) {
      log("warn", "email.photo_attachment_missing", {
        quotationId: quote.id,
        storagePath: photo.storagePath,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  return sendAndRecord({
    businessId,
    quotationId: quote.id,
    to,
    subject,
    message,
    attachments: [
      { filename: `${quote.quoteNumber}.pdf`, content: pdf },
      ...photoAttachments,
    ],
    throwOnFailure: true,
    logLabel: "quote email",
  });
}

/**
 * Send an invoice by email.
 * Returns the created EmailRecord (status PENDING → SENT on success).
 * Requires SMTP credentials or a Resend API key — else ApiError 503.
 * `isChaser` respects the client's PECR email-chaser opt-out.
 */
export async function sendInvoiceEmail(
  ownerId: string,
  businessId: string,
  invoiceId: string,
  opts: { to?: string; subject?: string; message?: string; isChaser?: boolean } = {},
) {
  const invoice = await getInvoiceForOwner(ownerId, businessId, invoiceId);
  const send = await getTransportForBusiness(businessId);
  if (!send) throw new ApiError(emailNotConfiguredMessage(), 503);
  if (invoice.aiWarningsJson) {
    throw new ApiError("This invoice contains AI-drafted content that has not been reviewed. Review it before sending.", 409);
  }

  if (opts.isChaser && invoice.clientId) {
    const client = await db.client.findFirst({ where: { id: invoice.clientId, businessId }, select: { emailChaserOptOut: true } });
    if (client?.emailChaserOptOut) {
      throw new ApiError("This client has opted out of payment chaser emails.", 409);
    }
  }

  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true, email: true, settings: { select: { paymentLinkUrl: true } } },
  });
  if (!business) throw new ApiError("No business profile found", 404);

  const to = opts.to?.trim() || invoice.client?.email?.trim() || "";
  if (!to) throw new ApiError("No recipient email address — add one to the client profile.", 400);

  // Payment front door: only an issued, still-unpaid invoice gets a payment
  // link + QR. Credit notes, drafts, voids and fully paid invoices stay as is.
  const payable =
    invoice.type === "INVOICE" &&
    (invoice.status === "SENT" || invoice.status === "OVERDUE" || invoice.status === "PARTIAL") &&
    invoice.outstandingPence > 0;

  const dueDateFormatted = invoice.dueAt
    ? new Date(invoice.dueAt).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" })
    : "";

  // One canonical bank-transfer block (same reference the public share page
  // shows) so a payment can be auto-matched from the import feed.
  const bank = await getBankTransferDetails(businessId, invoice.invoiceNumber);
  const bankLines: string[] = [];
  if (bank) {
    if (bank.bankName) bankLines.push(`Bank: ${bank.bankName}`);
    if (bank.sortCode) bankLines.push(`Sort code: ${bank.sortCode}`);
    if (bank.accountNumber) bankLines.push(`Account number: ${bank.accountNumber}`);
    if (bank.accountName) bankLines.push(`Account name: ${bank.accountName}`);
    bankLines.push(`Reference: ${bank.paymentReference}`);
  }
  const bankDetails = bankLines.length > 0 ? `\n\nPayment details:\n${bankLines.join("\n")}` : "";
  // Bring-your-own payment page (Stripe Payment Link, PayPal, …) — the same
  // link the public page shows, so the client can pay by card in one tap.
  const paymentLink =
    payable && isHttpUrl(business.settings?.paymentLinkUrl) ? business.settings.paymentLinkUrl : null;
  const paymentLinkText = paymentLink ? `\n\nPay online: ${paymentLink}` : "";

  const vars = {
    INVOICE_NUMBER: invoice.invoiceNumber,
    AMOUNT: formatPenceAsGBP(invoice.outstandingPence),
    DUE_DATE: dueDateFormatted,
    CLIENT_NAME: invoice.client?.companyName || invoice.client?.name || "there",
    BUSINESS_NAME: business.name,
  };
  const isCreditNote = invoice.type === "CREDIT_NOTE";
  const docLabel = isCreditNote ? "credit note" : "invoice";
  const defaultSubject = `${docLabel.charAt(0).toUpperCase() + docLabel.slice(1)} ${invoice.invoiceNumber}`;
  // Guard against a quotation template leaking into an invoice email (the
  // panel used to fill business quotation defaults here, sending "Your
  // quotation {QUOTE_NUMBER}" with a literal {SIGN_URL}).
  const defaultMessage = `Dear {CLIENT_NAME},\n\nPlease find attached our ${docLabel} {INVOICE_NUMBER} for {AMOUNT}${dueDateFormatted ? `, due on {DUE_DATE}` : ""}.${bankDetails}\n\nKind regards,\n{BUSINESS_NAME}`;
  const { subject, message } = resolveDocumentEmailCopy({
    subject: opts.subject,
    message: opts.message,
    defaultSubject,
    defaultMessage,
    vars,
  });

  const pdf = await renderInvoicePdf(ownerId, businessId, invoiceId);
  const attachments: EmailAttachment[] = [{ filename: `${invoice.invoiceNumber}.pdf`, content: pdf }];

  type PaymentInfo = { included: boolean; reason: "not-public" | "error" | null; message: string | null };
  let payment: PaymentInfo = { included: false, reason: null, message: null };

  let text = `${message}${paymentLinkText}`;
  let html: string | undefined;
  if (payable) {
    const base = text;
    try {
      const share = await getOrCreateInvoiceShareLink(businessId, invoice.id);
      const payUrl = `${share.url}#pay`;
      if (!isPubliclyReachableUrl(payUrl)) {
        // A localhost/LAN link or QR is unusable on the recipient's phone —
        // send the invoice without it and tell the sender why.
        log("warn", "invoice_email.payment_link_not_public", {
          invoiceId: invoice.id,
          appUrl: env.appUrl,
        });
        payment = {
          included: false,
          reason: "not-public",
          message: `The email was sent without a payment link or QR code because this app's public address (${env.appUrl}) isn't reachable from the internet. Set APP_URL to your public https address to include them.`,
        };
        if (html === undefined) html = textToHtml(base);
      } else {
        try {
          const block = await buildInvoicePaymentBlock({
            payUrl,
            invoiceNumber: invoice.invoiceNumber,
            amountPence: invoice.outstandingPence,
            businessName: business.name,
          });
          text = `${base}${block.textBlock}`;
          // Render the HTML from `base` only once — the card repeats the link,
          // so feeding it `text` would show the payment block twice.
          html = `${textToHtml(base)}${block.htmlBlock}`;
          attachments.push(block.attachment);
          payment = { included: true, reason: null, message: null };
        } catch (qrError) {
          // A QR failure must never block the invoice email — fall back to a
          // plain link that every client can still use.
          log("warn", "invoice_email.payment_qr_failed", {
            invoiceId: invoice.id,
            error: qrError instanceof Error ? qrError.message : String(qrError),
          });
          text = `${base}\n\nPay invoice ${invoice.invoiceNumber} online: ${payUrl}`;
          html = textToHtml(text);
          payment = {
            included: true,
            reason: null,
            message: "The QR code couldn't be generated, so the email carries a plain payment link instead.",
          };
        }
      }
    } catch (shareError) {
      log("warn", "invoice_email.payment_link_failed", {
        invoiceId: invoice.id,
        error: shareError instanceof Error ? shareError.message : String(shareError),
      });
      payment = {
        included: false,
        reason: "error",
        message: "The payment link could not be generated, so the email was sent without a payment link or QR code.",
      };
    }
  }

  const result = await sendAndRecord({
    businessId,
    invoiceId: invoice.id,
    to,
    subject,
    message: text,
    html,
    attachments,
    throwOnFailure: true,
    logLabel: "invoice email",
  });
  return { ...result, payment };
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
  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true, email: true },
  });
  if (!business?.email) return;

  const to = business.email;
const subject = stripHtml(`Quotation ${quoteNumber} has been accepted by ${acceptedByName}`);
   const message = `Hi ${business.name},\n\nYour quotation ${quoteNumber} has been accepted by ${acceptedByName}.\n\nYou can now proceed with the work or convert this quotation to an invoice.\n\nKind regards,\nQuotetoTax`;

  await sendAndRecord({
    businessId,
    to,
    subject,
    message,
    throwOnFailure: false,
    logLabel: "quote accepted notification",
  });
}

/** Send a notification to the business owner when a customer declines their quote. */
export async function sendQuoteDeclinedNotification(
  businessId: string,
  quoteNumber: string,
  reason: string | null,
) {
  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true, email: true },
  });
  if (!business?.email) return;

  const to = business.email;
const reasonLine = reason ? `\n\nReason provided: ${reason}` : "";
   const subject = stripHtml(`Quotation ${quoteNumber} has been declined`);
   const message = `Hi ${business.name},\n\nYour quotation ${quoteNumber} has been declined.${reasonLine}\n\nKind regards,\nQuotetoTax`;

  await sendAndRecord({
    businessId,
    to,
    subject,
    message,
    throwOnFailure: false,
    logLabel: "quote declined notification",
  });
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
  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true, email: true },
  });
  if (!business?.email) return;

  const to = business.email;
const subject = stripHtml(`Quotation ${quoteNumber} has been signed and accepted by ${signedByName}`);
   const message = `Hi ${business.name},\n\nYour quotation ${quoteNumber} has been digitally signed and accepted by ${signedByName}.\n\nThe signed PDF is attached to this email for your records.\n\nYou can now proceed with the work or convert this quotation to an invoice.\n\nKind regards,\nQuotetoTax`;

  await sendAndRecord({
    businessId,
    to,
    subject,
    message,
    attachments: [{ filename: `${quoteNumber}_signed.pdf`, content: signedPdfBuffer }],
    throwOnFailure: false,
    logLabel: "signed quote email",
  });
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
const subject = stripHtml(`Payment received — ${invoice.invoiceNumber}`);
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

  await sendAndRecord({
    businessId,
    to,
    subject,
    message,
    throwOnFailure: false,
    logLabel: "payment receipt",
  });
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
  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true },
  });
  if (!business) return;

  const to = clientEmail;
  const amount = grandTotalPence !== null ? formatPenceAsGBP(grandTotalPence) : "";
const subject = stripHtml(`Quotation ${quoteNumber} accepted`);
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

  await sendAndRecord({
    businessId,
    to,
    subject,
    message,
    throwOnFailure: false,
    logLabel: "quote accepted confirmation",
  });
}

// ---------------------------------------------------------------------------
// Pre-due payment reminder email (sent to client before invoice due date)
// ---------------------------------------------------------------------------

/** Send a pre-due reminder to the client. Fire-and-forget: never throws. */
export async function sendPreDueReminder(
  businessId: string,
  invoice: {
    id: string;
    invoiceNumber: string;
    type: "INVOICE" | "CREDIT_NOTE";
    status: string;
    currency: string;
    /** Live balance (gross minus non-bounced payments). */
    outstandingPence: number;
    dueAt: Date | null;
    client?: { email: string | null; name: string; companyName: string | null } | null;
  },
) {
  if (!invoice.client?.email) return;
  if (!invoice.dueAt) return;

  const business = await db.business.findFirst({
    where: { id: businessId },
    select: { name: true, settings: { select: { paymentLinkUrl: true } } },
  });
  if (!business) return;

  const to = invoice.client.email;
  const amount = formatPenceAsGBP(invoice.outstandingPence);
  const dueDate = invoice.dueAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const subject = stripHtml(`Reminder: ${invoice.invoiceNumber} due on ${dueDate}`);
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

  const payable =
    invoice.type === "INVOICE" &&
    (invoice.status === "SENT" || invoice.status === "OVERDUE" || invoice.status === "PARTIAL") &&
    invoice.outstandingPence > 0;
  const paymentLink =
    payable && isHttpUrl(business.settings?.paymentLinkUrl) ? business.settings.paymentLinkUrl : null;
  const messageWithLink = paymentLink ? `${message}\n\nPay online: ${paymentLink}` : message;

  const attachments: EmailAttachment[] = [];
  let text = messageWithLink;
  let html: string | undefined;
  if (payable) {
    const base = text;
    try {
      const share = await getOrCreateInvoiceShareLink(businessId, invoice.id);
      const payUrl = `${share.url}#pay`;
      try {
        const block = await buildInvoicePaymentBlock({
          payUrl,
          invoiceNumber: invoice.invoiceNumber,
          amountPence: invoice.outstandingPence,
          businessName: business.name,
        });
        text = `${base}${block.textBlock}`;
        html = `${textToHtml(text)}${block.htmlBlock}`;
        attachments.push(block.attachment);
      } catch (qrError) {
        log("warn", "pre_due_reminder.payment_qr_failed", {
          invoiceId: invoice.id,
          error: qrError instanceof Error ? qrError.message : String(qrError),
        });
        text = `${base}\n\nPay invoice ${invoice.invoiceNumber} online: ${payUrl}`;
        html = textToHtml(text);
      }
    } catch (shareError) {
      log("warn", "pre_due_reminder.payment_link_failed", {
        invoiceId: invoice.id,
        error: shareError instanceof Error ? shareError.message : String(shareError),
      });
    }
  }

  await sendAndRecord({
    businessId,
    invoiceId: invoice.id,
    to,
    subject,
    message: text,
    html,
    attachments,
    throwOnFailure: false,
    logLabel: "pre-due reminder",
  });
}

// ---------------------------------------------------------------------------
// Quote follow-up email (sent to client on manual follow-up)
// ---------------------------------------------------------------------------

/** Send a follow-up email for a sent quotation. Returns the created EmailRecord. */
export async function sendQuoteFollowUp(
  ownerId: string,
  businessId: string,
  quotationId: string,
  opts: { to?: string; message?: string } = {},
) {
  const quote = await getQuoteForOwner(ownerId, businessId, quotationId);
  const send = await getTransportForBusiness(businessId);
  if (!send) throw new ApiError(emailNotConfiguredMessage(), 503);
  if (quote.status !== "SENT") throw new ApiError("Follow-up can only be sent for quotations with SENT status.", 409);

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
const subject = stripHtml(`Following up on quotation ${quote.quoteNumber}`);
   const message = fillTemplate(
     opts.message?.trim() || `Dear {CLIENT_NAME},\n\nI hope you are well.\n\nI am following up on quotation {QUOTE_NUMBER} which was sent to you${sentDate ? ` on {SENT_DATE}` : ""}. Please let us know if you have any questions or would like to proceed.\n\nKind regards,\n{BUSINESS_NAME}`,
     vars,
   );

  return sendAndRecord({
    businessId,
    quotationId: quote.id,
    to,
    subject,
    message,
    throwOnFailure: true,
    logLabel: "quote follow-up",
  });
}

// ----------------------------------------------------------------------------
// Client portal magic link email — fire-and-forget, no EmailRecord
// ----------------------------------------------------------------------------

/**
 * Send a magic-link email to a client for portal access. Best-effort: never
 * throws — a broken email shouldn't block the flow. Returns true if sent.
 */
export async function sendClientPortalMagicLink(
  clientEmail: string,
  clientName: string,
  businessName: string,
  magicLinkUrl: string,
): Promise<boolean> {
  const send = getTransport();
  if (!send) return false;

const subject = stripHtml(`Sign in to ${businessName} portal`);
   const message = [
     `Hi ${clientName},`,
     "",
     `Click the link below to sign in to the ${businessName} client portal.`,
     "This link expires in 15 minutes and can only be used once.",
     "",
     magicLinkUrl,
     "",
     "If you didn't request this, you can safely ignore this email.",
   ].join("\n");

  try {
    await emailBreaker.call(
      () =>
        retry(
          () => send.send({ to: clientEmail, subject, text: message }),
          { attempts: 3, baseDelayMs: 300, maxDelayMs: 2000, isRetryable: emailRetryable },
        ),
      emailRetryable,
    );
    log("info", "portal.magic_link_sent", { email: clientEmail });
    return true;
  } catch (e) {
    log("warn", "portal.magic_link_failed", { email: clientEmail, error: emailFailureMessage(e) });
    return false;
  }
}

// ----------------------------------------------------------------------------
// Team invitation email — fire-and-forget, no EmailRecord (org-level)
// ----------------------------------------------------------------------------

export async function sendTeamInvitationEmail(
  to: string,
  orgName: string,
  role: string,
  acceptUrl: string,
  expiresAt: Date,
) {
  const send = getTransport();
  if (!send) return;

  const expiresStr = expiresAt.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
  const roleLabel = role === "owner" ? "Owner" : role === "admin" ? "Admin" : "Member";

const subject = stripHtml(`You've been invited to join ${orgName} on QuotetoTax`);
   const message = [
     `Hi,`,
     ``,
     `You've been invited to join ${orgName} on QuotetoTax as a ${roleLabel}.`,
     ``,
     `Click the link below to accept (expires ${expiresStr}):`,
     acceptUrl,
     ``,
     `If you weren't expecting this, you can safely ignore this email.`,
   ].join("\n");

  try {
    await emailBreaker.call(
      () =>
        retry(
          () => send.send({ to, subject, text: message }),
          { attempts: 3, baseDelayMs: 300, maxDelayMs: 2000, isRetryable: emailRetryable },
        ),
      emailRetryable,
    );
    log("info", `Invitation email sent to ${to}`);
  } catch (e) {
    log("warn", `Failed to send invitation email to ${to}: ${emailFailureMessage(e)}`);
  }
}

// ----------------------------------------------------------------------------
// Login notification — fire-and-forget, sent when a new device signs in
// ----------------------------------------------------------------------------

function parseDeviceFromUA(ua: string | null): string {
  if (!ua) return "Unknown device";
  if (/iphone/i.test(ua)) return "iPhone";
  if (/ipad/i.test(ua)) return "iPad";
  if (/android/i.test(ua)) return "Android device";
  if (/windows/i.test(ua)) return "Windows PC";
  if (/mac os/i.test(ua)) return "Mac";
  if (/linux/i.test(ua)) return "Linux PC";
  return ua.slice(0, 80);
}

export async function sendLoginNotificationEmail(
  to: string,
  name: string | null,
  userAgent: string | null,
  ip: string | null,
): Promise<void> {
  const send = getTransport();
  if (!send) return;

  const device = parseDeviceFromUA(userAgent);
  const time = new Date().toLocaleString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    timeZoneName: "short",
  });

const subject = "New sign-in to QuotetoTax";
   const message = [
     `Hi ${name || "there"},`,
     "",
     "We noticed a new sign-in to your QuotetoTax account:",
     "",
     `Device: ${device}`,
     `IP address: ${ip || "Unknown"}`,
     `Time: ${time}`,
     "",
     "If this was you, you can ignore this email.",
     "",
     "If you don't recognise this activity, change your password immediately",
     "and contact support.",
   ].join("\n");

  try {
    await emailBreaker.call(
      () =>
        retry(
          () => send.send({ to, subject, text: message }),
          { attempts: 3, baseDelayMs: 300, maxDelayMs: 2000, isRetryable: emailRetryable },
        ),
      emailRetryable,
    );
    log("info", "email.login_notification_sent", { to });
  } catch (e) {
    log("warn", "email.login_notification_failed", { to, error: emailFailureMessage(e) });
  }
}
