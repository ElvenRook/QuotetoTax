import { afterEach, describe, expect, it, vi } from "vitest";
import {
  devMfaBypassEnabled,
  emailVerificationRequired,
  env,
  isInstallerManaged,
  parseAppUrl,
  parsePort,
  parsePositiveInt,
  parseUserIdAllowlist,
} from "@/lib/env";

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

  it("requires a valid HTTPS URL in production", () => {
    vi.stubEnv("NODE_ENV", "production");
    try {
      expect(parseAppUrl("https://app.example.com")).toBe("https://app.example.com");
      expect(() => parseAppUrl("http://app.example.com")).toThrow("APP_URL must be a valid HTTPS URL in production.");
      expect(() => parseAppUrl("")).toThrow("APP_URL must be a valid HTTPS URL in production.");
      expect(() => parseAppUrl("ftp://app.example.com")).toThrow("APP_URL must be a valid HTTPS URL in production.");
    } finally {
      vi.unstubAllEnvs();
    }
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

describe("parsePositiveInt — AI daily limit validation", () => {
  it("accepts positive integers", () => {
    expect(parsePositiveInt("1", 50)).toBe(1);
    expect(parsePositiveInt("200", 50)).toBe(200);
  });

  it("falls back on zero, negative, fractional, and non-numeric values", () => {
    expect(parsePositiveInt("0", 50)).toBe(50);
    expect(parsePositiveInt("-1", 50)).toBe(50);
    expect(parsePositiveInt("1.5", 50)).toBe(50);
    expect(parsePositiveInt("abc", 50)).toBe(50);
    expect(parsePositiveInt(undefined, 50)).toBe(50);
  });

  it("exposes a default per-user AI limit", () => {
    expect(env.aiUserDailyLimit).toBeGreaterThan(0);
  });
});

describe("parseUserIdAllowlist", () => {
  it("trims entries, removes blanks, and deduplicates IDs", () => {
    expect(parseUserIdAllowlist(" user-1, ,user-2,user-1 ")).toEqual(["user-1", "user-2"]);
    expect(parseUserIdAllowlist("")).toEqual([]);
  });
});

describe("isInstallerManaged — managed desktop install marker", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is on for 1/true (QTT_INSTALLER, written by the installer)", () => {
    for (const raw of ["1", "true", "TRUE"]) {
      vi.stubEnv("QTT_INSTALLER", raw);
      expect(isInstallerManaged(), `QTT_INSTALLER=${raw}`).toBe(true);
    }
  });

  it("is off when unset or set to anything else", () => {
    vi.stubEnv("QTT_INSTALLER", "");
    expect(isInstallerManaged()).toBe(false);
    for (const raw of ["0", "false", "yes", "installer"]) {
      vi.stubEnv("QTT_INSTALLER", raw);
      expect(isInstallerManaged(), `QTT_INSTALLER=${raw}`).toBe(false);
    }
  });

  it("only skips email verification for installer-managed installs", () => {
    vi.stubEnv("QTT_INSTALLER", "1");
    expect(emailVerificationRequired()).toBe(false);
    vi.stubEnv("QTT_INSTALLER", "");
    expect(emailVerificationRequired()).toBe(true);
  });
});

describe("devMfaBypassEnabled — dev-only MFA escape hatch", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("is off by default and for unrecognised values", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_MFA_BYPASS", "");
    expect(devMfaBypassEnabled()).toBe(false);
    for (const raw of ["0", "false", "yes", "on"]) {
      vi.stubEnv("DEV_MFA_BYPASS", raw);
      expect(devMfaBypassEnabled(), `DEV_MFA_BYPASS=${raw}`).toBe(false);
    }
  });

  it("is on for 1/true in development", () => {
    vi.stubEnv("NODE_ENV", "development");
    vi.stubEnv("DEV_MFA_BYPASS", "1");
    expect(devMfaBypassEnabled()).toBe(true);
    vi.stubEnv("DEV_MFA_BYPASS", "true");
    expect(devMfaBypassEnabled()).toBe(true);
  });

  it("is hard-off outside development even when the flag is set", () => {
    vi.stubEnv("DEV_MFA_BYPASS", "1");
    for (const nodeEnv of ["production", "test"]) {
      vi.stubEnv("NODE_ENV", nodeEnv);
      expect(devMfaBypassEnabled(), `NODE_ENV=${nodeEnv}`).toBe(false);
    }
  });
});