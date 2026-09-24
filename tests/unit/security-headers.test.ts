import { describe, it, expect } from "vitest";
import { securityHeaders } from "@/lib/security-headers";

function header(key: string): string | undefined {
  return securityHeaders.find((h) => h.key.toLowerCase() === key.toLowerCase())?.value;
}

describe("securityHeaders (BS-06)", () => {
  it("sets Cross-Origin-Opener-Policy: same-origin", () => {
    expect(header("Cross-Origin-Opener-Policy")).toBe("same-origin");
  });

  it("disables the legacy XSS auditor", () => {
    expect(header("X-XSS-Protection")).toBe("0");
  });

  it("keeps the existing hardening headers", () => {
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(header("Cross-Origin-Resource-Policy")).toBe("same-origin");
    expect(header("Permissions-Policy")).toContain("camera=()");
  });

  it("omits HSTS outside production (dev must not cache the upgrade)", () => {
    // vitest runs with NODE_ENV=test
    expect(header("Strict-Transport-Security")).toBeUndefined();
  });

  it("emits no duplicate header names", () => {
    const keys = securityHeaders.map((h) => h.key.toLowerCase());
    expect(new Set(keys).size).toBe(keys.length);
  });
});
