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

/**
 * Generate a share-message body for WhatsApp / copy-link flows.
 * Used by InvoiceEmailPanel, CreditNoteEmailPanel, and EmailSendPanel.
 */
export function shareText(clientName: string, documentName: string, url: string): string {
  return `Hi ${clientName},\n\nHere's your ${documentName}: ${url}\n\nPlease let me know if you have any questions.`;
}
