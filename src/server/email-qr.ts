import "server-only";

import QRCode from "qrcode";
import { formatPenceAsGBP, type Money } from "@/lib/money";
import { escapeHtml } from "@/lib/email-templates";
import type { EmailAttachment } from "@/server/email-transport";

/** Fixed, short Content-ID. Resend requires CID values under 128 chars. */
export const PAYMENT_QR_CID = "payment-qr";

const QR_FILENAME = "payment-qr.png";

/**
 * Render a payment URL to a PNG buffer.
 *
 * Generated locally (no external image host), so the QR works offline and in
 * privacy mode. 360 px source displayed at 180 px keeps it crisp on retina
 * screens without bloating the email.
 */
export async function generatePaymentQrPng(url: string): Promise<Buffer> {
  return QRCode.toBuffer(url, {
    type: "png",
    width: 360,
    margin: 1,
    errorCorrectionLevel: "M",
    color: { dark: "#0f172a", light: "#ffffff" },
  });
}

export interface InvoicePaymentBlockInput {
  /** Public share-page URL with the `#pay` fragment. */
  payUrl: string;
  invoiceNumber: string;
  /** Outstanding amount at send time — informational only; the page shows
   *  the live figure. */
  amountPence: Money | null;
  businessName: string;
}

export interface InvoicePaymentBlock {
  /** Appended to the plain-text body (works without HTML support). */
  textBlock: string;
  /** HTML card with the CID image + a clickable fallback link. */
  htmlBlock: string;
  attachment: EmailAttachment;
}

/**
 * Build the payment call-to-action embedded in invoice and reminder emails.
 *
 * The QR always targets the stable public share page — never a Stripe
 * Checkout URL, which expires in ~24 hours. The page itself presents whichever
 * methods the business enabled (bank transfer by default).
 */
export async function buildInvoicePaymentBlock(
  input: InvoicePaymentBlockInput,
): Promise<InvoicePaymentBlock> {
  const { payUrl, invoiceNumber, amountPence, businessName } = input;
  const safeUrl = escapeHtml(payUrl);
  const safeNumber = escapeHtml(invoiceNumber);
  const safeBusiness = escapeHtml(businessName);
  const amountLabel =
    amountPence !== null && Number.isFinite(amountPence)
      ? formatPenceAsGBP(amountPence)
      : null;

  // Keep the blank-line separator: filtering empty strings out of the array
  // used to glue this block onto the end of the previous sentence
  // ("…where available.Pay invoice INV-…").
  const textLines = [
    `Pay invoice ${invoiceNumber} online: ${payUrl}`,
    "Scan the QR code in this email to pay on your phone.",
    amountLabel ? `Amount due when this email was sent: ${amountLabel}.` : "",
  ].filter(Boolean);
  const textBlock = `\n\n${textLines.join("\n")}`;

  const htmlBlock = `
<div style="margin:24px 0 0;padding:16px;border:1px solid #e5e7eb;border-radius:12px;text-align:center;">
  <p style="margin:0 0 4px;font-size:15px;font-weight:600;color:#111827;">Pay invoice ${safeNumber} online</p>
  <p style="margin:0 0 12px;font-size:13px;color:#4b5563;">Scan the QR code with your phone, or use the link below.</p>
  <img src="cid:${PAYMENT_QR_CID}" width="180" height="180" alt="QR code to pay invoice ${safeNumber}" style="display:block;margin:0 auto;border:0;" />
  <p style="margin:12px 0 0;font-size:14px;"><a href="${safeUrl}" style="color:#047857;font-weight:600;">Pay online / view payment details</a></p>
  <p style="margin:6px 0 0;font-size:12px;color:#6b7280;word-break:break-all;">${safeUrl}</p>
  <p style="margin:6px 0 0;font-size:12px;color:#6b7280;">${amountLabel ? `Amount due when this email was sent: ${escapeHtml(amountLabel)}.` : `From ${safeBusiness}.`}</p>
</div>`.trim();

  const attachment: EmailAttachment = {
    filename: QR_FILENAME,
    content: await generatePaymentQrPng(payUrl),
    contentType: "image/png",
    cid: PAYMENT_QR_CID,
  };

  return { textBlock, htmlBlock, attachment };
}
