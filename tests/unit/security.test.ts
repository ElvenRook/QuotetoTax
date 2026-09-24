import { describe, expect, it } from "vitest";
import { intParam } from "@/lib/query";
import { secretsEqual } from "@/server/email";
import { secretFromUri } from "@/components/settings/SecuritySettings";

describe("intParam", () => {
  it("parses a normal integer", () => {
    expect(intParam("10", 50)).toBe(10);
    expect(intParam("0", 50)).toBe(0);
  });

  it("falls back for missing values", () => {
    expect(intParam(null, 50)).toBe(50);
  });

  it("falls back for non-numeric input (NaN guard)", () => {
    expect(intParam("abc", 50)).toBe(50);
    expect(intParam("1.5", 50)).toBe(50);
    expect(intParam("", 50)).toBe(50);
  });

  it("falls back for negative integers", () => {
    expect(intParam("-3", 50)).toBe(50);
  });

  it("respects a minimum bound", () => {
    expect(intParam("0", 1, { min: 1 })).toBe(1);
    expect(intParam("2", 1, { min: 1 })).toBe(2);
  });

  it("clamps to the maximum bound (IV-02)", () => {
    expect(intParam("500", 10, { min: 1, max: 100 })).toBe(100);
    expect(intParam("101", 10, { min: 1, max: 100 })).toBe(100);
    expect(intParam("100", 10, { min: 1, max: 100 })).toBe(100);
    expect(intParam("10", 10, { min: 1, max: 100 })).toBe(10);
  });

  it("still falls back below the minimum when a max is set", () => {
    expect(intParam("0", 10, { min: 1, max: 100 })).toBe(10);
    expect(intParam("abc", 10, { min: 1, max: 100 })).toBe(10);
  });

  it("supports negative fallbacks for sentinel parsing", () => {
    expect(intParam("30", -1, { min: 0, max: 3650 })).toBe(30);
    expect(intParam("-5", -1, { min: 0, max: 3650 })).toBe(-1);
    expect(intParam("abc", -1, { min: 0, max: 3650 })).toBe(-1);
  });
});

describe("secretsEqual", () => {
  it("accepts matching secrets", () => {
    expect(secretsEqual("secret-value", "secret-value")).toBe(true);
  });

  it("rejects different secrets", () => {
    expect(secretsEqual("secret-value", "other-value")).toBe(false);
  });

  it("rejects secrets of different lengths", () => {
    expect(secretsEqual("short", "a-much-longer-secret")).toBe(false);
  });

  it("rejects empty vs non-empty", () => {
    expect(secretsEqual("", "x")).toBe(false);
  });
});

describe("secretFromUri", () => {
  it("extracts the secret from an otpauth URI", () => {
    const uri = "otpauth://totp/Quotation%20Master:me%40x.com?secret=JBSWY3DPEHPK3PXP&issuer=Quotation%20Master";
    expect(secretFromUri(uri)).toBe("JBSWY3DPEHPK3PXP");
  });

  it("returns an empty string for malformed URIs", () => {
    expect(secretFromUri("not-a-uri")).toBe("");
  });

  it("returns an empty string when no secret is present", () => {
    expect(secretFromUri("otpauth://totp/me@x.com?issuer=X")).toBe("");
  });
});