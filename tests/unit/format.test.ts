import { describe, expect, it } from "vitest";
import { parseISODate, toISODate, formatDate } from "@/lib/format";

describe("parseISODate — strict ISO date parsing", () => {
  it("parses a valid date", () => {
    const d = parseISODate("2026-08-17");
    expect(d).not.toBeNull();
    expect(d?.getFullYear()).toBe(2026);
    expect(d?.getMonth()).toBe(7);
    expect(d?.getDate()).toBe(17);
  });

  it("parses the last day of a leap-year February", () => {
    expect(parseISODate("2024-02-29")).not.toBeNull();
  });

  it("rejects impossible dates instead of rolling them over", () => {
    expect(parseISODate("2026-02-30")).toBeNull();
    expect(parseISODate("2025-02-29")).toBeNull();
    expect(parseISODate("2026-13-01")).toBeNull();
    expect(parseISODate("2026-04-31")).toBeNull();
    expect(parseISODate("2026-00-10")).toBeNull();
    expect(parseISODate("2026-01-00")).toBeNull();
  });

  it("rejects malformed input", () => {
    expect(parseISODate("17/08/2026")).toBeNull();
    expect(parseISODate("2026-8-17")).toBeNull();
    expect(parseISODate("2026-08-17T10:00:00Z")).toBeNull();
    expect(parseISODate("")).toBeNull();
    expect(parseISODate(null)).toBeNull();
    expect(parseISODate("2026-08")).toBeNull();
  });

  it("round-trips with toISODate", () => {
    const d = parseISODate("2026-08-17");
    expect(d).not.toBeNull();
    expect(toISODate(d)).toBe("2026-08-17");
  });

  it("formatDate renders a friendly date and guards invalid values", () => {
    expect(formatDate("2026-08-17")).toMatch(/17 Aug 2026/);
    expect(formatDate("not-a-date")).toBe("—");
    expect(formatDate(null)).toBe("—");
  });
});
