/**
 * Static security headers applied to every path from `next.config.ts`.
 *
 * Lives in `src/lib` (not inline in the config) so tests can assert the set
 * without importing the Next config, which uses `__dirname` and is not
 * test-environment friendly.
 *
 * CSP is deliberately NOT here: it needs a per-request nonce, so it is built
 * by `src/lib/csp.ts` and emitted by the proxy (`src/proxy.ts`).
 */
export const securityHeaders: Array<{ key: string; value: string }> = [
  // Only send HSTS in production — in dev the browser caches it and forces
  // HTTP→HTTPS upgrades even after switching the dev server to plain HTTP.
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" }]
    : []),
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(self), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  // BS-06: sever cross-origin window interactions (opener side-channels) at
  // the browsing-context level; explicit 0 opts legacy engines out of the
  // deprecated XSS auditor per current browser-vendor guidance.
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "X-XSS-Protection", value: "0" },
];
