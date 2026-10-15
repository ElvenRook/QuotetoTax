import { describe, it, expect } from "vitest";
import { buildCsp } from "@/lib/csp";

describe("buildCsp", () => {
  it("uses a strict nonce-based script-src in production", () => {
    const csp = buildCsp({ nonce: "abc123", isDev: false });
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-eval'/);
  });

  it("keeps unsafe-inline and unsafe-eval in dev for Turbopack HMR", () => {
    const csp = buildCsp({ nonce: "abc123", isDev: true });
    expect(csp).toContain("script-src 'self' 'unsafe-inline' 'unsafe-eval'");
    expect(csp).not.toContain("nonce-");
  });

  it("keeps style-src unsafe-inline but not script-src unsafe-inline in prod", () => {
    const csp = buildCsp({ nonce: "n1", isDev: false });
    expect(csp).toContain("style-src 'self' 'unsafe-inline'");
    expect(csp).not.toMatch(/script-src[^;]*'unsafe-inline'/);
  });

  it("includes the Sentry origin in connect-src when a DSN is set", () => {
    const csp = buildCsp({
      nonce: "abc123",
      sentryDsn: "https://key@glitchtip.example.com/42",
    });
    expect(csp).toContain("connect-src 'self' https://challenges.cloudflare.com https://api.stripe.com https://*.stripe.com https://glitchtip.example.com");
  });

  it("ignores a malformed DSN", () => {
    const csp = buildCsp({ nonce: "abc123", sentryDsn: "not-a-url" });
    expect(csp).toContain("connect-src 'self'");
  });

  it("allows Cloudflare Turnstile (challenge iframe + widget script)", () => {
    const csp = buildCsp({ nonce: "abc123", isDev: false });
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic' https://challenges.cloudflare.com");
    expect(csp).toContain("frame-src https://challenges.cloudflare.com");
    expect(csp).toContain("connect-src 'self' https://challenges.cloudflare.com https://api.stripe.com https://*.stripe.com");
  });

  it("narrows Stripe script-src to js.stripe.com only", () => {
    const csp = buildCsp({ nonce: "abc123", isDev: false });
    expect(csp).toContain("https://js.stripe.com");
    // Ensure *.stripe.com wildcard is NOT in script-src (only js.stripe.com)
    const scriptSrcSection = csp.split(";").find((s) => s.trim().startsWith("script-src"));
    expect(scriptSrcSection).toBeDefined();
    expect(scriptSrcSection).not.toContain("*.stripe.com");
  });

  it("keeps the static directives intact", () => {
    const csp = buildCsp({ nonce: "abc123" });
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("img-src 'self' data: blob:");
    expect(csp).toContain("font-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("worker-src 'self'");
    expect(csp).toContain("manifest-src 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
  });
});