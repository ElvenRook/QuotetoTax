import { describe, expect, it } from "vitest";
import { distributePence } from "@/lib/calc/clientPricing";

describe("distributePence", () => {
  it("splits proportionally and sums exactly to target", () => {
    const charges = distributePence([150000, 120000], 295000);
    expect(charges).toEqual([163889, 131111]);
    expect(charges.reduce((a, b) => a + b, 0)).toBe(295000);
  });

  it("keeps all lines unchanged when target equals base", () => {
    const charges = distributePence([1000, 2500, 500], 4000);
    expect(charges).toEqual([1000, 2500, 500]);
  });

  it("folds overhead/profit into line prices with a rounding remainder", () => {
    // base 20000 + overhead 1000 + profit 1000 -> target 22000 across two equal lines
    const charges = distributePence([10000, 10000], 22000);
    expect(charges.reduce((a, b) => a + b, 0)).toBe(22000);
    expect(charges).toEqual([11000, 11000]);
  });

  it("returns zeros when there is no weight", () => {
    expect(distributePence([0, 0], 500)).toEqual([0, 0]);
  });

  it("handles empty input", () => {
    expect(distributePence([], 0)).toEqual([]);
  });

  it("returns exactly the target for a single line", () => {
    expect(distributePence([10], 12345)).toEqual([12345]);
  });

  it("never sums above or below target across many lines", () => {
    const weights = [1, 1, 1, 1, 1, 1, 1, 1, 1, 1];
    const charges = distributePence(weights, 29999);
    expect(charges.reduce((a, b) => a + b, 0)).toBe(29999);
    expect(charges.every((c) => c >= 0)).toBe(true);
  });
});