import { describe, expect, it } from "vitest";
import { lineSubtotalPence, computeInvoiceTotals } from "@/lib/calc/invoice";

describe("lineSubtotalPence", () => {
  it("prefers hours × rate over qty × unitCost when both are present", () => {
    expect(
      lineSubtotalPence({
        quantity: 2,
        unitCostPence: 5000,
        labourHours: 8,
        labourRatePencePerHour: 4800,
      }),
    ).toBe(38_400); // 8 × 4800
  });

  it("falls back to qty × unitCost when no labour hours", () => {
    expect(
      lineSubtotalPence({
        quantity: 2,
        unitCostPence: 5000,
        labourHours: null,
        labourRatePencePerHour: null,
      }),
    ).toBe(10_000); // 2 × 5000
  });

  it("uses hours × rate even when quantity/unitCost absent", () => {
    expect(
      lineSubtotalPence({
        quantity: 0,
        unitCostPence: null,
        labourHours: 3,
        labourRatePencePerHour: 4000,
      }),
    ).toBe(12_000); // 3 × 4000
  });

  it("returns zero for an empty line", () => {
    expect(
      lineSubtotalPence({
        quantity: 0,
        unitCostPence: null,
        labourHours: null,
        labourRatePencePerHour: null,
      }),
    ).toBe(0);
  });

  it("returns zero when quantity > 0 but unitCostPence is null", () => {
    expect(
      lineSubtotalPence({
        quantity: 5,
        unitCostPence: null,
        labourHours: null,
        labourRatePencePerHour: null,
      }),
    ).toBe(0);
  });

  it("handles fractional labour hours (rounded by mulHoursPrice)", () => {
    // 2.5 hours × £60/hr = 150.00 → 15000p
    expect(
      lineSubtotalPence({
        quantity: 1,
        unitCostPence: 0,
        labourHours: 2.5,
        labourRatePencePerHour: 6000,
      }),
    ).toBe(15_000);
  });
});

describe("computeInvoiceTotals", () => {
  const standardItems = [
    { quantity: 1, unitCostPence: 100_000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 2000, isConfirmed: true },
    { quantity: 2, unitCostPence: 5000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 2000, isConfirmed: true },
  ];

  it("computes net, 20% VAT and grand total", () => {
    const r = computeInvoiceTotals(standardItems, { vatRateBp: 2000, isCisReverseCharge: false });
    // net = 100000 + 10000 = 110000
    // vat = 20% of 110000 = 22000
    // grand = 132000
    expect(r.netSubtotalPence).toBe(110_000);
    expect(r.vatAmountPence).toBe(22_000);
    expect(r.grandTotalPence).toBe(132_000);
    expect(r.cisVatWouldHaveBeenPence).toBeNull();
  });

  it("zeroes VAT under CIS reverse charge and records what would have applied", () => {
    const r = computeInvoiceTotals(standardItems, { vatRateBp: 2000, isCisReverseCharge: true });
    expect(r.vatAmountPence).toBe(0);
    expect(r.cisVatWouldHaveBeenPence).toBe(22_000);
    expect(r.grandTotalPence).toBe(110_000);
  });

  it("uses per-line VAT rates (mixed 20% + 5%)", () => {
    const mixed = [
      { quantity: 1, unitCostPence: 100_000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 2000, isConfirmed: true },
      { quantity: 2, unitCostPence: 5000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 500, isConfirmed: true },
    ];
    const r = computeInvoiceTotals(mixed, { vatRateBp: 2000, isCisReverseCharge: false });
    // net = 110000
    // line 1 vat = 20% of 100000 = 20000
    // line 2 vat = 5% of 10000 = 500
    // vat = 20500
    expect(r.netSubtotalPence).toBe(110_000);
    expect(r.vatAmountPence).toBe(20_500);
    expect(r.grandTotalPence).toBe(130_500);
  });

  it("skips unconfirmed items in totals", () => {
    const items = [
      { quantity: 1, unitCostPence: 50_000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 2000, isConfirmed: true },
      { quantity: 1, unitCostPence: 30_000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 2000, isConfirmed: false },
    ];
    const r = computeInvoiceTotals(items, { vatRateBp: 2000, isCisReverseCharge: false });
    expect(r.netSubtotalPence).toBe(50_000);
    expect(r.vatAmountPence).toBe(10_000);
    expect(r.grandTotalPence).toBe(60_000);
  });

  it("treats isConfirmed undefined as unconfirmed (skipped from totals)", () => {
    const items = [
      { quantity: 1, unitCostPence: 20_000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 2000 },
    ];
    const r = computeInvoiceTotals(items, { vatRateBp: 2000, isCisReverseCharge: false });
    expect(r.netSubtotalPence).toBe(0);
    expect(r.grandTotalPence).toBe(0);
  });

  it("returns zeros for an empty line items array", () => {
    const r = computeInvoiceTotals([], { vatRateBp: 2000, isCisReverseCharge: false });
    expect(r.netSubtotalPence).toBe(0);
    expect(r.vatAmountPence).toBe(0);
    expect(r.grandTotalPence).toBe(0);
    expect(r.cisVatWouldHaveBeenPence).toBeNull();
  });

  it("handles negative unitCostPence (credit note lines)", () => {
    const items = [
      { quantity: 1, unitCostPence: -100_000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 2000, isConfirmed: true },
    ];
    const r = computeInvoiceTotals(items, { vatRateBp: 2000, isCisReverseCharge: false });
    expect(r.netSubtotalPence).toBe(-100_000);
    expect(r.vatAmountPence).toBe(-20_000);
    expect(r.grandTotalPence).toBe(-120_000);
  });

  it("handles labour-hour lines with CIS reverse charge", () => {
    const items = [
      { quantity: 1, unitCostPence: null, labourHours: 10, labourRatePencePerHour: 5000, vatRateBp: 2000, isConfirmed: true },
    ];
    const r = computeInvoiceTotals(items, { vatRateBp: 2000, isCisReverseCharge: true });
    // net = 10 × 5000 = 50000
    expect(r.netSubtotalPence).toBe(50_000);
    expect(r.vatAmountPence).toBe(0);
    expect(r.cisVatWouldHaveBeenPence).toBe(10_000); // 20% of 50000
    expect(r.grandTotalPence).toBe(50_000);
  });
});
