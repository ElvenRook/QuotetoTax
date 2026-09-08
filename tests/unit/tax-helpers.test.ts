import { describe, it, expect } from "vitest";
import {
  parseTaxYear,
  toPence,
  toDate,
  toBool,
  bigintToNumber,
} from "@/server/tax-helpers";

// ---------------------------------------------------------------------------
// parseTaxYear
// ---------------------------------------------------------------------------

describe("parseTaxYear", () => {
  it("returns the number for valid tax year strings", () => {
    expect(parseTaxYear("2026")).toBe(2026);
    expect(parseTaxYear("2025")).toBe(2025);
    expect(parseTaxYear("2100")).toBe(2100);
    expect(parseTaxYear("2000")).toBe(2000);
  });

  it("throws 400 for non-numeric strings", () => {
    expect(() => parseTaxYear("abc")).toThrow("Invalid tax year");
    expect(() => parseTaxYear("")).toThrow("Invalid tax year");
  });

  it("throws 400 for out-of-range values", () => {
    expect(() => parseTaxYear("1999")).toThrow("Invalid tax year");
    expect(() => parseTaxYear("2101")).toThrow("Invalid tax year");
  });

  it("throws 400 for non-finite values", () => {
    expect(() => parseTaxYear("Infinity")).toThrow("Invalid tax year");
    expect(() => parseTaxYear("NaN")).toThrow("Invalid tax year");
  });
});

// ---------------------------------------------------------------------------
// toPence
// ---------------------------------------------------------------------------

describe("toPence", () => {
  it("converts number to bigint pence", () => {
    expect(toPence(100, "test")).toBe(BigInt(100));
    expect(toPence(0, "test")).toBe(BigInt(0));
    expect(toPence(123.456, "test")).toBe(BigInt(123)); // rounds down
  });

  it("returns 0n for undefined and null", () => {
    expect(toPence(undefined, "test")).toBe(BigInt(0));
    expect(toPence(null, "test")).toBe(BigInt(0));
  });

  it("rounds to nearest integer", () => {
    expect(toPence(123.5, "test")).toBe(BigInt(124));
    expect(toPence(123.4, "test")).toBe(BigInt(123));
  });

  it("throws for negative values", () => {
    expect(() => toPence(-1, "amount")).toThrow("Invalid amount");
  });

  it("throws for non-finite values", () => {
    expect(() => toPence(Infinity, "amount")).toThrow("Invalid amount");
    expect(() => toPence(NaN, "amount")).toThrow("Invalid amount");
  });

  it("includes field name in error message", () => {
    expect(() => toPence(-1, "grossPay")).toThrow("grossPay");
  });
});

// ---------------------------------------------------------------------------
// toDate
// ---------------------------------------------------------------------------

describe("toDate", () => {
  it("parses valid ISO date strings", () => {
    const d = toDate("2025-06-15");
    expect(d).toBeInstanceOf(Date);
    expect(d?.getUTCFullYear()).toBe(2025);
    expect(d?.getUTCMonth()).toBe(5); // June = 5
    expect(d?.getUTCDate()).toBe(15);
  });

  it("returns null for falsy values", () => {
    expect(toDate(null)).toBeNull();
    expect(toDate(undefined)).toBeNull();
    expect(toDate("")).toBeNull();
    expect(toDate(0)).toBeNull();
  });

  it("returns null for non-string values", () => {
    expect(toDate(123)).toBeNull();
    expect(toDate(true)).toBeNull();
  });

  it("returns null for invalid date strings", () => {
    expect(toDate("not-a-date")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// toBool
// ---------------------------------------------------------------------------

describe("toBool", () => {
  it("returns the value when already boolean", () => {
    expect(toBool(true)).toBe(true);
    expect(toBool(false)).toBe(false);
  });

  it("parses string 'true' and '1'", () => {
    expect(toBool("true")).toBe(true);
    expect(toBool("1")).toBe(true);
  });

  it("does not match uppercase 'TRUE' (case-sensitive)", () => {
    expect(toBool("TRUE")).toBe(false);
  });

  it("parses string 'false' and '0' as false", () => {
    expect(toBool("false")).toBe(false);
    expect(toBool("0")).toBe(false);
    expect(toBool("anything")).toBe(false);
  });

  it("returns default for unknown types", () => {
    expect(toBool(null)).toBe(false);
    expect(toBool(undefined)).toBe(false);
    expect(toBool(42)).toBe(false);
    expect(toBool(null, true)).toBe(true);
  });
});

// ---------------------------------------------------------------------------
// bigintToNumber
// ---------------------------------------------------------------------------

describe("bigintToNumber", () => {
  it("converts specified bigint fields to number", () => {
    const input = { a: BigInt(100), b: "hello", c: BigInt(200) };
    const result = bigintToNumber(input, "a", "c");
    expect(result.a).toBe(100);
    expect(result.b).toBe("hello");
    expect(result.c).toBe(200);
    expect(typeof result.a).toBe("number");
  });

  it("does not mutate the original", () => {
    const input = { a: BigInt(50) };
    const result = bigintToNumber(input, "a");
    expect(typeof input.a).toBe("bigint");
    expect(typeof result.a).toBe("number");
  });

  it("handles empty keys list", () => {
    const input = { a: BigInt(99), b: "text" };
    const result = bigintToNumber(input);
    expect(typeof result.a).toBe("bigint");
    expect(result.b).toBe("text");
  });

  it("ignores non-existent keys", () => {
    const input = { a: BigInt(10) };
    const result = bigintToNumber(input, "missing");
    expect(result.a).toBe(BigInt(10)); // unchanged
  });

  it("skips non-bigint values in target fields", () => {
    const input = { a: 42, b: "not-a-bigint" };
    const result = bigintToNumber(input, "a", "b");
    expect(result.a).toBe(42); // unchanged
    expect(result.b).toBe("not-a-bigint");
  });
});
