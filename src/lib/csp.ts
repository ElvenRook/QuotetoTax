export type CspOptions = {
  /** Per-request nonce, generated fresh on the edge (proxy). */
  nonce: string;
  /** Dev keeps 'unsafe-eval' (Turbopack HMR) and 'unsafe-inline'; prod goes strict. */
  isDev?: boolean;
  /** Optional Sentry-compatible (GlitchTip) client DSN; its origin is added to connect-src. */
  sentryDsn?: string;
};

/**
 * Builds the Content-Security-Policy header value. Pure and side-effect free so
 * it can be unit tested and shared by the proxy (per-request nonce) without
 * importing anything Next-specific.
 *
 * Production drops 'unsafe-inline'/'unsafe-eval' from script-src in favour of a
 * per-request nonce + 'strict-dynamic' (Next.js applies the nonce to its inline
 * bootstrap/RSC scripts). style-src keeps 'unsafe-inline': Tailwind/React style
 * attributes are pervasive and the script vector is the meaningful risk.
 */
export function buildCsp({ nonce, isDev = false, sentryDsn }: CspOptions): string {
  const scriptSrc = isDev
    ? "'self' 'unsafe-inline' 'unsafe-eval' https://challenges.cloudflare.com https://js.stripe.com http://localhost:8400"
    : `'self' 'nonce-${nonce}' 'strict-dynamic' https://challenges.cloudflare.com https://js.stripe.com`;

  const connectSrc = ["'self'", "https://challenges.cloudflare.com", "https://api.stripe.com", "https://*.stripe.com"];
  // Dev-only allowance so impeccable live mode can load (never in production).
  if (isDev) connectSrc.push("http://localhost:8400");
  const clientSentryDsn = sentryDsn?.trim();
  if (clientSentryDsn) {
    try {
      const origin = new URL(clientSentryDsn).origin;
      if (origin && origin !== "null") connectSrc.push(origin);
    } catch {
      // Malformed DSN — app still works; client errors simply stay local.
    }
  }

  return [
    "default-src 'self'",
    `script-src ${scriptSrc}`,
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self'",
    `connect-src ${connectSrc.join(" ")}`,
    "object-src 'none'",
    "base-uri 'self'",
    // PWA: the offline service worker and web app manifest are same-origin only.
    "worker-src 'self'",
    "manifest-src 'self'",
    // Turnstile renders its challenge inside an iframe hosted by Cloudflare.
    // Stripe Checkout also loads in an iframe from *.stripe.com.
    "frame-src https://challenges.cloudflare.com https://*.stripe.com",
    "frame-ancestors 'none'",
    "form-action 'self'",
  ].join("; ");
}