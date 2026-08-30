import { describe, expect, it } from "vitest";
import {
  taxYearStart,
  taxYearEnd,
  quarterDefinitions,
  currentTaxYearAndQuarter,
} from "@/server/tax-quarters";

describe("tax year utilities", () => {
  describe("taxYearStart / taxYearEnd", () => {
    it("taxYearStart returns 6 April of previous calendar year", () => {
      const start = taxYearStart(2026);
      expect(start.getFullYear()).toBe(2025);
      expect(start.getMonth()).toBe(3); // April (0-indexed)
      expect(start.getDate()).toBe(6);
    });

    it("taxYearEnd returns 5 April of the tax year", () => {
      const end = taxYearEnd(2026);
      expect(end.getFullYear()).toBe(2026);
      expect(end.getMonth()).toBe(3); // April
      expect(end.getDate()).toBe(5);
    });
  });

  describe("quarterDefinitions", () => {
    it("returns exactly 4 quarters for a given tax year", () => {
      const quarters = quarterDefinitions(2026);
      expect(quarters).toHaveLength(4);
      expect(quarters.map((q) => q.quarter)).toEqual([1, 2, 3, 4]);
    });

    it("Q1 covers 6 Apr to 5 Jul with deadline 31 Jul", () => {
      const q = quarterDefinitions(2026)[0];
      expect(q.startDate).toEqual(new Date(2025, 3, 6)); // 6 Apr 2025
      expect(q.endDate).toEqual(new Date(2025, 6, 5)); // 5 Jul 2025
      expect(q.deadline).toEqual(new Date(2025, 6, 31)); // 31 Jul 2025
    });

    it("Q2 covers 6 Jul to 5 Oct with deadline 31 Oct", () => {
      const q = quarterDefinitions(2026)[1];
      expect(q.startDate).toEqual(new Date(2025, 6, 6)); // 6 Jul 2025
      expect(q.endDate).toEqual(new Date(2025, 9, 5)); // 5 Oct 2025
      expect(q.deadline).toEqual(new Date(2025, 9, 31)); // 31 Oct 2025
    });

    it("Q3 covers 6 Oct to 5 Jan with deadline 31 Jan", () => {
      const q = quarterDefinitions(2026)[2];
      expect(q.startDate).toEqual(new Date(2025, 9, 6)); // 6 Oct 2025
      expect(q.endDate).toEqual(new Date(2026, 0, 5)); // 5 Jan 2026
      expect(q.deadline).toEqual(new Date(2026, 0, 31)); // 31 Jan 2026
    });

    it("Q4 covers 6 Jan to 5 Apr with deadline 30 Apr", () => {
      const q = quarterDefinitions(2026)[3];
      expect(q.startDate).toEqual(new Date(2026, 0, 6)); // 6 Jan 2026
      expect(q.endDate).toEqual(new Date(2026, 3, 5)); // 5 Apr 2026
      expect(q.deadline).toEqual(new Date(2026, 3, 30)); // 30 Apr 2026
    });

    it("quarters are contiguous (no gaps)", () => {
      const quarters = quarterDefinitions(2026);
      for (let i = 0; i < quarters.length - 1; i++) {
        const currentEnd = quarters[i].endDate.getTime();
        const nextStart = quarters[i + 1].startDate.getTime();
        // Q2 starts day after Q1 ends, etc.
        expect(nextStart - currentEnd).toBe(24 * 60 * 60 * 1000); // 1 day
      }
    });
  });

  describe("currentTaxYearAndQuarter", () => {
    it("before 6 April → previous tax year", () => {
      // 1 Jan 2026 is before 6 Apr 2026 → tax year 2025/26 = 2026
      const result = currentTaxYearAndQuarter(new Date(2026, 0, 15));
      expect(result.taxYear).toBe(2026);
    });

    it("on 6 April → new tax year", () => {
      const result = currentTaxYearAndQuarter(new Date(2026, 3, 6));
      expect(result.taxYear).toBe(2027);
    });

    it("5 April is still in Q4 of the current tax year", () => {
      const result = currentTaxYearAndQuarter(new Date(2026, 3, 5));
      expect(result.taxYear).toBe(2026);
      expect(result.quarter).toBe(4);
    });

    it("7 April is Q1 of the new tax year", () => {
      const result = currentTaxYearAndQuarter(new Date(2026, 3, 7));
      expect(result.taxYear).toBe(2027);
      expect(result.quarter).toBe(1);
    });

    it("15 July 2025 is Q2 of tax year 2025/26", () => {
      const result = currentTaxYearAndQuarter(new Date(2025, 6, 15));
      expect(result.taxYear).toBe(2026);
      expect(result.quarter).toBe(2);
    });

    it("15 October 2025 is Q3 of tax year 2025/26", () => {
      const result = currentTaxYearAndQuarter(new Date(2025, 9, 15));
      expect(result.taxYear).toBe(2026);
      expect(result.quarter).toBe(3);
    });

    it("15 January 2026 is Q4 of tax year 2025/26", () => {
      const result = currentTaxYearAndQuarter(new Date(2026, 0, 15));
      expect(result.taxYear).toBe(2026);
      expect(result.quarter).toBe(4);
    });

    it("15 March 2026 is Q4 of tax year 2025/26", () => {
      const result = currentTaxYearAndQuarter(new Date(2026, 2, 15));
      expect(result.taxYear).toBe(2026);
      expect(result.quarter).toBe(4);
    });
  });
});
