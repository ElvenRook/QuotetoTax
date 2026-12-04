/**
 * Stripe Checkout return URLs for the public share page.
 *
 * Like `portalInvoiceReturnUrls`, every URL is derived from the canonical
 * `APP_URL` — never the request's `Origin`, which is client-controlled for
 * non-browser callers. The `#pay` fragment keeps the client on the payment
 * section after the redirect.
 */
export function shareInvoiceReturnUrls(
  appUrl: string,
  token: string,
): { successUrl: string; cancelUrl: string } {
  const base = appUrl.replace(/\/+$/, "");
  const page = `${base}/s/${encodeURIComponent(token)}`;
  return {
    successUrl: `${page}?paid=1#pay`,
    cancelUrl: `${page}?cancelled=1#pay`,
  };
}
