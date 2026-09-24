import { describe, expect, it } from "vitest";
import { env, parseAppUrl, parsePort } from "@/lib/env";

describe("env object — D-06 no dead SQLite fallback", () => {
  it("does not expose a databaseUrl field", () => {
    expect(env).not.toHaveProperty("databaseUrl");
  });

  it("contains no file: SQLite default anywhere in its values", () => {
    for (const value of Object.values(env)) {
      if (typeof value === "string") {
        expect(value).not.toContain("file:");
      }
    }
  });
});

describe("parseAppUrl — APP_URL validation", () => {
  it("accepts http and https URLs", () => {
    expect(parseAppUrl("https://app.example.com")).toBe("https://app.example.com");
    expect(parseAppUrl("http://localhost:3000")).toBe("http://localhost:3000");
  });

  it("rejects non-URL values and non-http(s) protocols", () => {
    expect(parseAppUrl("not a url")).toBe("http://localhost:3000");
    expect(parseAppUrl("")).toBe("http://localhost:3000");
    expect(parseAppUrl("ftp://files.example.com")).toBe("http://localhost:3000");
  });

  it("accepts URLs with paths", () => {
    expect(parseAppUrl("https://example.com/quote-app")).toBe("https://example.com/quote-app");
  });
});

describe("parsePort — EMAIL_PORT validation", () => {
  it("accepts in-range integers", () => {
    expect(parsePort("587", 587)).toBe(587);
    expect(parsePort("465", 587)).toBe(465);
    expect(parsePort("1", 587)).toBe(1);
    expect(parsePort("65535", 587)).toBe(65535);
  });

  it("falls back on out-of-range or non-numeric values", () => {
    expect(parsePort("0", 587)).toBe(587);
    expect(parsePort("70000", 587)).toBe(587);
    expect(parsePort("abc", 587)).toBe(587);
    expect(parsePort("", 587)).toBe(587);
    expect(parsePort("587.5", 587)).toBe(587);
  });
});