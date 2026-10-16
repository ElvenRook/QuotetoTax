import { describe, it, expect } from "vitest";
import {
  turnoverAmountPence,
  reclaimableExpenseVatPence,
  expenseDeductiblePence,
  vatComponentOfGrossPence,
  netVatPositionPence,
  vatAdjustmentFor,
  snapVatRateBp,
  deriveExpenseVat,
} from "@/lib/calc/vat-rules";

describe("vat-rules", () => {
  describe("turnoverAmountPence", () => {
    const row = { grandTotalPence: 12_000, vatAmountPence: 2_000 };

    it("counts the gross under cash basis", () => {
      expect(turnoverAmountPence(row, "cash")).toBe(12_000);
    });

    it("excludes recoverable VAT under accruals", () => {
      expect(turnoverAmountPence(row, "accruals")).toBe(10_000);
    });

    it("collapses to gross when vatAmountPence is null/absent (unregistered)", () => {
      expect(turnoverAmountPence({ grandTotalPence: 12_000, vatAmountPence: null }, "accruals")).toBe(12_000);
      expect(turnoverAmountPence({ grandTotalPence: 12_000, vatAmountPence: undefined }, "cash")).toBe(12_000);
    });

    it("accepts bigint values", () => {
      expect(turnoverAmountPence({ grandTotalPence: 12_000n, vatAmountPence: 2_000n }, "accruals")).toBe(10_000);
    });
  });

  describe("reclaimableExpenseVatPence", () => {
    it("returns the VAT amount when reclaimable", () => {
      expect(reclaimableExpenseVatPence({ amountPence: 12_000, vatAmountPence: 2_000, isVatReclaimable: true })).toBe(2_000);
    });

    it("returns 0 when not reclaimable or missing", () => {
      expect(reclaimableExpenseVatPence({ amountPence: 12_000, vatAmountPence: 2_000, isVatReclaimable: false })).toBe(0);
      expect(reclaimableExpenseVatPence({ amountPence: 12_000 })).toBe(0);
    });
  });

  describe("expenseDeductiblePence", () => {
    const row = { amountPence: 12_000, vatAmountPence: 2_000, isVatReclaimable: true };

    it("uses the gross under cash basis", () => {
      expect(expenseDeductiblePence(row, "cash")).toBe(12_000);
    });

    it("nets off reclaimable VAT under accruals", () => {
      expect(expenseDeductiblePence(row, "accruals")).toBe(10_000);
    });

    it("keeps irrecoverable VAT deductible under accruals", () => {
      expect(
        expenseDeductiblePence({ amountPence: 12_000, vatAmountPence: 2_000, isVatReclaimable: false }, "accruals"),
      ).toBe(12_000);
    });
  });

  describe("vatComponentOfGrossPence", () => {
    it("extracts VAT from a standard-rate gross amount", () => {
      expect(vatComponentOfGrossPence(12_000, 2_000)).toBe(2_000);
    });

    it("extracts VAT from a reduced-rate gross amount", () => {
      expect(vatComponentOfGrossPence(10_500, 500)).toBe(500);
    });

    it("handles awkward gross figures with integer rounding", () => {
      // £10.99 at 20% → net £9.16 (round(1099×10000/12000)=916), VAT £1.83
      expect(vatComponentOfGrossPence(1_099, 2_000)).toBe(183);
    });

    it("returns 0 for zero/absent rates and zero amounts", () => {
      expect(vatComponentOfGrossPence(12_000, 0)).toBe(0);
      expect(vatComponentOfGrossPence(12_000, -100)).toBe(0);
      expect(vatComponentOfGrossPence(0, 2_000)).toBe(0);
    });
  });

  describe("netVatPositionPence", () => {
    it("is positive when output exceeds input", () => {
      expect(netVatPositionPence(5_000, 3_000)).toBe(2_000);
    });

    it("is negative when input exceeds output", () => {
      expect(netVatPositionPence(3_000, 5_000)).toBe(-2_000);
    });

    it("is zero when balanced", () => {
      expect(netVatPositionPence(4_000, 4_000)).toBe(0);
    });
  });

  describe("vatAdjustmentFor", () => {
    it("classifies a positive position as an expense (box 30)", () => {
      expect(vatAdjustmentFor(2_000)).toEqual({
        kind: "expense",
        amountPence: 2_000,
        expensePence: 2_000,
        incomePence: 0,
      });
    });

    it("classifies a negative position as other income (box 16)", () => {
      expect(vatAdjustmentFor(-1_500)).toEqual({
        kind: "income",
        amountPence: -1_500,
        expensePence: 0,
        incomePence: 1_500,
      });
    });

    it("classifies zero as no adjustment", () => {
      expect(vatAdjustmentFor(0)).toEqual({ kind: null, amountPence: 0, expensePence: 0, incomePence: 0 });
    });
  });

  describe("snapVatRateBp", () => {
    it("snaps to 20% within 1 percentage point", () => {
      expect(snapVatRateBp(1_950)).toBe(2_000);
      expect(snapVatRateBp(2_000)).toBe(2_000);
      expect(snapVatRateBp(2_090)).toBe(2_000);
    });

    it("snaps to 5% within 1 percentage point", () => {
      expect(snapVatRateBp(480)).toBe(500);
      expect(snapVatRateBp(550)).toBe(500);
    });

    it("returns null outside the snap window and for non-positive rates", () => {
      expect(snapVatRateBp(1_200)).toBeNull();
      expect(snapVatRateBp(0)).toBeNull();
      expect(snapVatRateBp(-200)).toBeNull();
    });
  });

  describe("deriveExpenseVat", () => {
    it("derives a standard-rate pair from total and VAT", () => {
      expect(deriveExpenseVat(12_000, 2_000)).toEqual({ vatRateBp: 2_000, vatAmountPence: 2_000 });
    });

    it("derives a reduced-rate pair", () => {
      expect(deriveExpenseVat(10_500, 500)).toEqual({ vatRateBp: 500, vatAmountPence: 500 });
    });

    it("returns null when VAT is absent, zero, or >= total", () => {
      expect(deriveExpenseVat(12_000, 0)).toBeNull();
      expect(deriveExpenseVat(0, 0)).toBeNull();
      expect(deriveExpenseVat(1_000, 1_000)).toBeNull();
      expect(deriveExpenseVat(1_000, 1_500)).toBeNull();
    });

    it("returns null for non-standard rates", () => {
      // 17.5% won't snap
      expect(deriveExpenseVat(11_750, 1_750)).toBeNull();
    });

    it("is null-safe on non-finite inputs", () => {
      expect(deriveExpenseVat(Number.NaN, 100)).toBeNull();
      expect(deriveExpenseVat(1_000, Number.POSITIVE_INFINITY)).toBeNull();
    });
  });
});
