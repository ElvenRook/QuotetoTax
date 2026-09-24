import { describe, it, expect } from "vitest";
import { isTrustedWriteOrigin, isWriteMethod } from "@/lib/origin";

describe("isWriteMethod", () => {
  it("matches the state-changing methods case-insensitively", () => {
    expect(isWriteMethod("POST")).toBe(true);
    expect(isWriteMethod("PUT")).toBe(true);
    expect(isWriteMethod("PATCH")).toBe(true);
    expect(isWriteMethod("DELETE")).toBe(true);
    expect(isWriteMethod("post")).toBe(true);
  });

  it("does not match reads or OPTIONS", () => {
    expect(isWriteMethod("GET")).toBe(false);
    expect(isWriteMethod("HEAD")).toBe(false);
    expect(isWriteMethod("OPTIONS")).toBe(false);
    expect(isWriteMethod("TRACE")).toBe(false);
  });
});

describe("isTrustedWriteOrigin", () => {
  const self = "https://app.example.com";
  const allowed = ["https://app.example.com"];

  it("allows requests with no Origin header (server-to-server callers)", () => {
    expect(isTrustedWriteOrigin(null, self, allowed)).toBe(true);
    expect(isTrustedWriteOrigin("", self, allowed)).toBe(true);
  });

  it("rejects the opaque Origin: null (sandboxed iframes, data: documents)", () => {
    expect(isTrustedWriteOrigin("null", self, allowed)).toBe(false);
  });

  it("allows same-origin writes", () => {
    expect(isTrustedWriteOrigin(self, self, allowed)).toBe(true);
  });

  it("allows the canonical APP_URL even when the request Host differs", () => {
    expect(isTrustedWriteOrigin("https://app.example.com", "http://internal:3000", allowed)).toBe(true);
  });

  it("rejects a foreign origin (classic CSRF)", () => {
    expect(isTrustedWriteOrigin("https://evil.example.com", self, allowed)).toBe(false);
    expect(isTrustedWriteOrigin("http://localhost:3000", self, allowed)).toBe(false);
  });

  it("rejects when no allowed extras are configured", () => {
    expect(isTrustedWriteOrigin("https://evil.example.com", self, [])).toBe(false);
  });

  it("trims stray whitespace around the Origin value", () => {
    expect(isTrustedWriteOrigin(` ${self} `, self, allowed)).toBe(true);
    expect(isTrustedWriteOrigin(" https://evil.example.com ", self, allowed)).toBe(false);
  });

  it("does not match by substring (scheme/host must match exactly)", () => {
    expect(isTrustedWriteOrigin("https://app.example.com.evil.com", self, allowed)).toBe(false);
    expect(isTrustedWriteOrigin("http://app.example.com", self, ["https://app.example.com"])).toBe(false);
  });
});
