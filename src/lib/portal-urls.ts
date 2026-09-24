/**
 * Stripe Checkout return URLs for the client portal (audit BS-04).
 *
 * Always derived from the canonical `APP_URL` — never from the request's
 * `Origin` header, which is client-controlled for non-browser callers. A
 * forged Origin must not be able to aim the post-payment redirect at an
 * attacker host.
 */
export function portalInvoiceReturnUrls(
  appUrl: string,
  invoiceId: string,
): { successUrl: string; cancelUrl: string } {
  const base = appUrl.replace(/\/+$/, "");
  return {
    successUrl: `${base}/portal/invoices/${invoiceId}?paid=1`,
    cancelUrl: `${base}/portal/invoices/${invoiceId}?cancelled=1`,
  };
}
