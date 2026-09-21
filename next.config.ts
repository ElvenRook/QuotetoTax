import type { NextConfig } from "next";

// CSP is not set here: it needs a per-request nonce, so the proxy
// (src/proxy.ts via src/lib/csp.ts) emits it. The headers below are all
// static values that don't change per request.
const securityHeaders = [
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
];

const nextConfig: NextConfig = {
  // Each mode gets its own distDir so dev/build never collide (a prod build's
  // stale manifest in `.next` 404s routes when Turbopack dev starts on top of
  // it). The e2e suite runs its own dev server on :3100; give it a separate
  // distDir too so it never collides with the :3000 dev server's lock.
  distDir: process.env.NEXT_E2E_DIST
    ? ".next-e2e"
    : process.env.NODE_ENV === "development"
      ? ".next-dev"
      : ".next",
  // Allow LAN origins for mobile testing — the dev script auto-detects the
  // machine's LAN IP and sets NEXT_ALLOWED_DEV_ORIGINS.
  allowedDevOrigins: process.env.NEXT_ALLOWED_DEV_ORIGINS
    ? process.env.NEXT_ALLOWED_DEV_ORIGINS.split(",")
    : [],
  async rewrites() {
    return [
      {
        source: "/verify-email/:path*",
        destination: "/api/auth/verify-email/:path*",
      },
      {
        source: "/verify-email",
        destination: "/api/auth/verify-email",
      },
      {
        source: "/send-verification-email/:path*",
        destination: "/api/auth/send-verification-email/:path*",
      },
      {
        source: "/send-verification-email",
        destination: "/api/auth/send-verification-email",
      },
    ];
  },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  poweredByHeader: false,
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
