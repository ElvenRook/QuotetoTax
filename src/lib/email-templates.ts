// ----------------------------------------------------------------------------
// Email templates — shared between server senders and client email panels
// ----------------------------------------------------------------------------

/**
 * Escape HTML special characters to prevent XSS via email content.
 */
export function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Strip HTML tags from a string to prevent tag injection into subject lines.
 */
export function stripHtml(s: string): string {
  return s.replace(/<[^>]*>/g, "").replace(/&[a-zA-Z]+;/g, "");
}

/**
 * Fill {TOKEN} placeholders in a template string.
 * Unknown tokens are left untouched.
 */
export function fillTemplate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{([A-Z_]+)\}/g, (m, key: string) => vars[key] ?? m);
}

/** Placeholders that only make sense in a quotation email. */
export function hasUnresolvedQuotationTokens(text: string): boolean {
  return /\{(?:QUOTE_NUMBER|SIGN_URL)\}/.test(text);
}

/**
 * True when a stored default template reads like a quotation template — it
 * still carries quotation-only placeholders or talks about a quotation. Used
 * to stop the business's quotation defaults leaking into invoice emails.
 */
export function looksLikeQuotationTemplate(text: string): boolean {
  return hasUnresolvedQuotationTokens(text) || /\bquotation\b/i.test(text);
}

/** Remove any placeholder the filler did not recognise from a short field. */
export function stripUnfilledTokens(text: string): string {
  return text.replace(/\{[A-Z_]+\}/g, "").replace(/[ \t]{2,}/g, " ").trim();
}

/**
 * Resolve the subject/body for an invoice or credit-note email. Caller-supplied
 * copy that still carries quotation-only placeholders is discarded in favour
 * of the built-in invoice default, so a stale quotation template can never
 * reach the client as "Your quotation {QUOTE_NUMBER}".
 */
export function resolveDocumentEmailCopy(input: {
  subject?: string;
  message?: string;
  defaultSubject: string;
  defaultMessage: string;
  vars: Record<string, string>;
}): { subject: string; message: string } {
  const rawSubject = input.subject?.trim() ?? "";
  const subjectTemplate =
    rawSubject && !hasUnresolvedQuotationTokens(rawSubject) ? rawSubject : input.defaultSubject;
  const subject = stripUnfilledTokens(stripHtml(fillTemplate(subjectTemplate, input.vars)));
  const rawMessage = input.message?.trim() ?? "";
  const messageTemplate =
    rawMessage && !hasUnresolvedQuotationTokens(rawMessage) ? rawMessage : input.defaultMessage;
  return { subject, message: fillTemplate(messageTemplate, input.vars) };
}

/**
 * Generate a share-message body for WhatsApp / copy-link flows.
 * Used by InvoiceEmailPanel, CreditNoteEmailPanel, and EmailSendPanel.
 */
export function shareText(clientName: string, documentName: string, url: string): string {
  return `Hi ${clientName},\n\nHere's your ${documentName}: ${url}\n\nPlease let me know if you have any questions.`;
}
