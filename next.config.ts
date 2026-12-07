import type { NextConfig } from "next";
import { securityHeaders } from "./src/lib/security-headers";

// CSP is not set here: it needs a per-request nonce, so the proxy
// (src/proxy.ts via src/lib/csp.ts) emits it. The static headers live in
// src/lib/security-headers.ts so tests can assert them without importing
// this config (which uses __dirname).

const nextConfig: NextConfig = {
  // Production builds emit a self-contained server under .next/standalone for
  // the Docker image (see Dockerfile). `next start` from a normal .next
  // directory keeps working — standalone is additive.
  output: "standalone",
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
  // Keep runtime data, local backups and test/agent artifacts out of the
  // per-route server traces. These globs are applied to route bundles only;
  // the instrumentation trace is produced by Turbopack and is cleaned up
  // afterwards by scripts/prune-standalone.mjs (run via `postbuild`).
  outputFileTracingExcludes: {
    "**": [
      "./data/**/*",
      "./backups/**/*",
      "./certificates/**/*",
      "./qa-artifacts/**/*",
      "./test-results/**/*",
      "./playwright-report/**/*",
      "./scratch/**/*",
      "./strix_runs/**/*",
      "./.next-dev/**/*",
      "./.next-e2e/**/*",
    ],
  },
  // Files read from disk at request time (both are required in standalone).
  outputFileTracingIncludes: {
    "**": [
      "./src/content/legal/**/*.md",
      "./docs/getting-started.md",
    ],
  },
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
