import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/env", () => ({
  env: { webhookSecret: "wh-secret", appUrl: "http://localhost:3000" },
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));
vi.mock("@/server/db", () => ({ db: {} }));

import { lineSubtotalPence, computeInvoiceTotals, calculateStatutoryInterest } from "@/server/invoices";

describe("lineSubtotalPence — labour-hours preference", () => {
  it("prefers hours × rate over qty × unitCost when both are present", () => {
    expect(
      lineSubtotalPence({
        quantity: 2,
        unitCostPence: 5000,
        labourHours: 8,
        labourRatePencePerHour: 4800,
      }),
    ).toBe(8 * 4800); // 38,400
  });

  it("falls back to qty × unitCost when no labour hours", () => {
    expect(
      lineSubtotalPence({
        quantity: 2,
        unitCostPence: 5000,
        labourHours: null,
        labourRatePencePerHour: null,
      }),
    ).toBe(10_000);
  });

  it("uses hours × rate even when quantity/unitCost absent", () => {
    expect(
      lineSubtotalPence({
        quantity: 0,
        unitCostPence: null,
        labourHours: 3,
        labourRatePencePerHour: 4000,
      }),
    ).toBe(12_000);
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
});

describe("computeInvoiceTotals — VAT & CIS reverse charge", () => {
  const items = [
    { quantity: 1, unitCostPence: 100_000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 2000 },
    { quantity: 2, unitCostPence: 5000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 2000 },
  ];

  it("computes net, 20% VAT and grand total", () => {
    const r = computeInvoiceTotals(items, { vatRateBp: 2000, isCisReverseCharge: false });
    expect(r.netSubtotalPence).toBe(110_000);
    expect(r.vatAmountPence).toBe(22_000);
    expect(r.grandTotalPence).toBe(132_000);
  });

  it("zeroes VAT under CIS reverse charge and records the VAT that would have applied", () => {
    const r = computeInvoiceTotals(items, { vatRateBp: 2000, isCisReverseCharge: true });
    expect(r.vatAmountPence).toBe(0);
    expect(r.cisVatWouldHaveBeenPence).toBe(22_000);
    expect(r.grandTotalPence).toBe(110_000);
  });

  it("uses per-line VAT rates (mixed 20% + 5%)", () => {
    const mixed = [
      { quantity: 1, unitCostPence: 100_000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 2000 },
      { quantity: 2, unitCostPence: 5000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 500 },
    ];
    const r = computeInvoiceTotals(mixed, { vatRateBp: 2000, isCisReverseCharge: false });
    expect(r.netSubtotalPence).toBe(110_000);
    expect(r.vatAmountPence).toBe(20_000 + 500); // 20% of £1,000 + 5% of £100
    expect(r.grandTotalPence).toBe(130_500);
  });
});

describe("calculateStatutoryInterest — Late Payment of Commercial Debts (Interest) Act 1998", () => {
  const baseRateBp = 500; // BoE base 5.00%
  const dueAt = new Date("2026-06-01T00:00:00Z");
  const asOf = new Date("2026-07-01T00:00:00Z"); // exactly 30 days later
  const outstandingPence = 1_200_000; // £12,000 → HIGH compensation tier (£100)

  it("charges BoE base + 8% p.a. and £100 compensation on a £12k debt", () => {
    const r = calculateStatutoryInterest({ dueAt, outstandingPence, baseRateBp, asOf });
    expect(r.statutoryRateBp).toBe(1300); // 13%
    expect(r.daysLate).toBe(30);
    // annual = 13% of £12,000 = £1,560; 30 days = £1560 × 30/365 = £128.219… → 128.22
    expect(r.interestPence).toBe(12_822);
    expect(r.compensationPence).toBe(10_000); // £100
  });

  it("uses the £70 tier for a £5,000 debt", () => {
    const r = calculateStatutoryInterest({ dueAt, outstandingPence: 500_000, baseRateBp, asOf });
    expect(r.compensationPence).toBe(7000); // £70
  });

  it("uses the £40 tier for a debt under £1,000", () => {
    const r = calculateStatutoryInterest({ dueAt, outstandingPence: 80_000, baseRateBp, asOf });
    expect(r.compensationPence).toBe(4000); // £40
  });

  it("returns zero interest while not yet late", () => {
    const r = calculateStatutoryInterest({ dueAt, outstandingPence, baseRateBp, asOf: new Date("2026-05-20T00:00:00Z") });
    expect(r.daysLate).toBe(0);
    expect(r.interestPence).toBe(0);
    expect(r.compensationPence).toBe(0);
  });

  it("returns zero for a fully paid invoice", () => {
    const r = calculateStatutoryInterest({ dueAt, outstandingPence: 0, baseRateBp, asOf });
    expect(r.interestPence).toBe(0);
    expect(r.compensationPence).toBe(0);
  });
});