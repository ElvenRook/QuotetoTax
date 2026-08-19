import { describe, expect, it } from "vitest";
import { toE164 } from "@/lib/phone";

describe("toE164 — UK phone → WhatsApp international form", () => {
  it("converts a UK mobile with the leading 0", () => {
    expect(toE164("07911 123456")).toBe("447911123456");
  });

  it("converts a UK landline with the leading 0", () => {
    expect(toE164("0117 496 0000")).toBe("441174960000");
  });

  it("keeps an already-international number (with +)", () => {
    expect(toE164("+44 7911 123456")).toBe("447911123456");
  });

  it("keeps a bare international number", () => {
    expect(toE164("447911123456")).toBe("447911123456");
  });

  it("handles the 00 international dialling prefix", () => {
    expect(toE164("00 44 7911 123456")).toBe("447911123456");
  });

  it("handles a UK mobile with the leading 0 already stripped", () => {
    expect(toE164("7911 123456")).toBe("447911123456");
  });

  it("returns null for empty or non-numeric input", () => {
    expect(toE164(null)).toBeNull();
    expect(toE164(undefined)).toBeNull();
    expect(toE164("")).toBeNull();
    expect(toE164("   ")).toBeNull();
    expect(toE164("abc")).toBeNull();
  });

  it("returns null for implausible lengths", () => {
    expect(toE164("123")).toBeNull();
    expect(toE164("+12345678901234567890")).toBeNull();
  });

  it("returns null for an ambiguous 10-digit number that is not a mobile", () => {
    // "1174960000" could be UK landline without the 0 — don't guess.
    expect(toE164("1174960000")).toBeNull();
  });
});