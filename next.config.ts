import type { NextConfig } from "next";

// CSP is not set here: it needs a per-request nonce, so the proxy
// (src/proxy.ts via src/lib/csp.ts) emits it. The headers below are all
// static values that don't change per request.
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
];

const nextConfig: NextConfig = {
  // The e2e suite runs its own dev server on :3100; give it a separate
  // distDir so it never collides with the :3000 dev server's .next lock.
  ...(process.env.NEXT_E2E_DIST ? { distDir: ".next-e2e" } : {}),
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  poweredByHeader: false,
  turbopack: {
    root: __dirname,
  },
};

export default nextConfig;
