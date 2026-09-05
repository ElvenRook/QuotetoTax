import { describe, it, expect } from "vitest";
import {
  calculateDepreciation,
  accumulatedDepreciation,
  type DepreciableAsset,
} from "@/lib/depreciation";

function asset(overrides: Partial<DepreciableAsset> = {}): DepreciableAsset {
  return {
    purchaseCostPence: 100000n, // £1,000
    depreciationMethod: "STRAIGHT_LINE",
    usefulLifeMonths: 60, // 5 years
    purchaseDate: new Date("2024-01-01"),
    ...overrides,
  };
}

describe("depreciation utility", () => {
  describe("STRAIGHT_LINE", () => {
    it("returns full cost when no purchase date", () => {
      const a = asset({ purchaseDate: null });
      expect(calculateDepreciation(a)).toBe(100000n);
    });

    it("returns full cost at purchase date", () => {
      const a = asset();
      expect(calculateDepreciation(a, new Date("2024-01-01"))).toBe(100000n);
    });

    it("depreciates evenly over useful life", () => {
      const a = asset(); // £1000 over 60 months = £16.67/month (integer: 100000n/60n = 1666n)
      // After 12 months: £1000 - 1666*12 = £1000 - £199.92 = £800.08
      const result = calculateDepreciation(a, new Date("2025-01-01"));
      expect(Number(result)).toBeCloseTo(80000, -2); // ~£800
    });

    it("reaches zero at end of useful life", () => {
      const a = asset();
      const result = calculateDepreciation(a, new Date("2029-01-01"));
      expect(Number(result)).toBeLessThan(100); // effectively zero (rounding)
    });

    it("stays at zero after useful life", () => {
      const a = asset();
      const result = calculateDepreciation(a, new Date("2030-01-01"));
      expect(Number(result)).toBeLessThan(100); // effectively zero
    });

    it("handles partial months correctly", () => {
      const a = asset();
      // After 6 months: £1000 - 1666*6 = £1000 - £99.96 = £900.04
      const result = calculateDepreciation(a, new Date("2024-07-01"));
      expect(Number(result)).toBeCloseTo(90000, -2); // ~£900
    });

    it("returns full cost when purchase date is in the future", () => {
      const a = asset({ purchaseDate: new Date("2025-01-01") });
      const result = calculateDepreciation(a, new Date("2024-06-01"));
      expect(result).toBe(100000n);
    });
  });

  describe("REDUCING_BALANCE", () => {
    it("returns full cost at purchase date", () => {
      const a = asset({ depreciationMethod: "REDUCING_BALANCE" });
      expect(calculateDepreciation(a, new Date("2024-01-01"))).toBe(100000n);
    });

    it("depreciates faster in early years", () => {
      const a = asset({ depreciationMethod: "REDUCING_BALANCE" });
      // After 12 months with 40% rate (2/5 years): 1000 * (1-0.4)^1 = 600
      const result = calculateDepreciation(a, new Date("2025-01-01"));
      // Due to integer math, should be approximately 60000
      expect(Number(result)).toBeGreaterThan(50000);
      expect(Number(result)).toBeLessThan(70000);
    });

    it("declines more slowly over time", () => {
      const a = asset({ depreciationMethod: "REDUCING_BALANCE" });
      const year1 = calculateDepreciation(a, new Date("2025-01-01"));
      const year2 = calculateDepreciation(a, new Date("2026-01-01"));
      const year3 = calculateDepreciation(a, new Date("2027-01-01"));
      // Each year should be less than the previous
      expect(Number(year2)).toBeLessThan(Number(year1));
      expect(Number(year3)).toBeLessThan(Number(year2));
    });
  });

  describe("accumulatedDepreciation", () => {
    it("is zero at purchase date", () => {
      const a = asset();
      expect(accumulatedDepreciation(a, new Date("2024-01-01"))).toBe(0n);
    });

    it("equals cost minus current value", () => {
      const a = asset();
      const asOf = new Date("2025-01-01");
      const current = calculateDepreciation(a, asOf);
      const accum = accumulatedDepreciation(a, asOf);
      expect(accum).toBe(a.purchaseCostPence - current);
    });
  });

  describe("edge cases", () => {
    it("handles zero cost", () => {
      const a = asset({ purchaseCostPence: 0n });
      expect(calculateDepreciation(a)).toBe(0n);
    });

    it("handles zero useful life", () => {
      const a = asset({ usefulLifeMonths: 0 });
      expect(calculateDepreciation(a, new Date("2025-01-01"))).toBe(0n);
    });

    it("handles negative purchase date difference gracefully", () => {
      const a = asset({ purchaseDate: new Date("2025-01-01") });
      const result = calculateDepreciation(a, new Date("2024-01-01"));
      expect(result).toBe(100000n);
    });
  });
});
