import type { NextConfig } from "next";

// Turbopack's dev server needs 'unsafe-eval' for HMR; production builds don't.
// Dropping it in prod removes an eval-based attack surface. 'unsafe-inline'
// stays because Next.js App Router injects inline bootstrap/RSC scripts —
// removing it needs a nonce mechanism (documented as a follow-up).
const scriptSrc = process.env.NODE_ENV === "production" ? "'self' 'unsafe-inline'" : "'self' 'unsafe-inline' 'unsafe-eval'";

// Optional Sentry-compatible (GlitchTip) client DSN. When set, its origin is
// added to the CSP connect-src so browser error reports can be delivered;
// otherwise the CSP is unchanged and client errors stay local to the console.
const connectSrc = ["'self'"];
const clientSentryDsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
if (clientSentryDsn) {
  try {
    const origin = new URL(clientSentryDsn).origin;
    if (origin && origin !== "null") connectSrc.push(origin);
  } catch {
    // Malformed DSN — app still works; client errors simply stay local.
  }
}

const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=(), usb=(), interest-cohort=()",
  },
  { key: "Cross-Origin-Resource-Policy", value: "same-origin" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      `script-src ${scriptSrc}`,
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob:",
      "font-src 'self'",
      `connect-src ${connectSrc.join(" ")}`,
      "object-src 'none'",
      "base-uri 'self'",
      "frame-ancestors 'none'",
      "form-action 'self'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  poweredByHeader: false,
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
