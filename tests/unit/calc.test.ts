import { describe, expect, it } from "vitest";
import { computeBreakdown } from "@/lib/calc/quote";
import type { CalcConfig, CalcLineItemInput } from "@/lib/calc/types";

function item(partial: Partial<CalcLineItemInput>): CalcLineItemInput {
  return {
    category: "OTHER",
    quantity: 1,
    unit: "",
    unitCostPence: null,
    labourHours: null,
    labourRatePencePerHour: null,
    markupBp: null,
    isConfirmed: true,
    ...partial,
  };
}

// ---------- Hand-computed reference quote (independently worked out here) ---
// Boiler replacement:
//   Labour  8h × £48.00/h          = £384.00
//   Boiler 1 × £1,250.00           = £1,250.00
//   Pipe   2 m × £35.00            = £70.00
//   Pump hire 1 day × £75.00       = £75.00
//   Waste disposal 1 × £50.00      = £50.00
//   Call-out 1 × £40.00            = £40.00
//   Labour markup 5%  = £19.20;  Material markup 10% = £132.00
//   base                    = £2,020.20
//   overhead 10%            = £202.02
//   contingency 5%          = £111.11
//   discount 2.5%           = £58.33
//   net (before VAT/profit) = £2,275.00
//   profit 10%              = £227.50
//   price excl VAT          = £2,502.50
//   VAT 20%                 = £500.50
//   grand total             = £3,003.00

const referenceItems: CalcLineItemInput[] = [
  item({ category: "LABOUR", quantity: 8, unit: "hrs", labourHours: 8, labourRatePencePerHour: 4800 }),
  item({ category: "MATERIAL", quantity: 1, unit: "unit", unitCostPence: 125_000 }),
  item({ category: "MATERIAL", quantity: 2, unit: "m", unitCostPence: 3500 }),
  item({ category: "EQUIPMENT", quantity: 1, unit: "day", unitCostPence: 7500 }),
  item({ category: "DISPOSAL", quantity: 1, unit: "tonne", unitCostPence: 5000 }),
  item({ category: "TRAVEL", quantity: 1, unit: "call-out", unitCostPence: 4000 }),
];

const referenceConfig: CalcConfig = {
  vatRateBp: 2000,
  labourMarkupBp: 500,
  materialMarkupBp: 1000,
  overheadPctBp: 1000,
  profitPctBp: 1000,
  contingencyPctBp: 500,
  discountType: "PERCENT",
  discountValueBp: 250,
};

describe("computeBreakdown — full quotation", () => {
  const r = computeBreakdown(referenceItems, referenceConfig);

  it("computes category subtotals", () => {
    expect(r.labourSubtotalPence).toBe(38_400);
    expect(r.materialSubtotalPence).toBe(132_000);
    expect(r.equipmentSubtotalPence).toBe(7500);
    expect(r.disposalSubtotalPence).toBe(5000);
    expect(r.travelSubtotalPence).toBe(4000);
    expect(r.subcontractorSubtotalPence).toBe(0);
    expect(r.otherSubtotalPence).toBe(0);
  });

  it("applies markups", () => {
    expect(r.markupTotalPence).toBe(15_120); // £19.20 + £132.00
    expect(r.baseSubtotalPence).toBe(202_020);
  });

  it("applies overhead, contingency and discount in order", () => {
    expect(r.overheadPence).toBe(20_202);
    expect(r.contingencyPence).toBe(11_111);
    expect(r.discountPence).toBe(5833);
    expect(r.netSubtotalPence).toBe(227_500);
  });

  it("computes profit, VAT and grand total", () => {
    expect(r.profitPence).toBe(22_750);
    expect(r.priceExclVatPence).toBe(250_250);
    expect(r.vatAmountPence).toBe(50_050);
    expect(r.grandTotalPence).toBe(300_300);
    expect(r.estimateProfitMarginBp).toBe(909);
  });

  it("per-item results carry markup breakdown", () => {
    const material = r.itemResults.find((i) => i.unitCostPence === 125_000)!;
    expect(material.amountPence).toBe(125_000);
    expect(material.markupPence).toBe(12_500);
    expect(material.totalPence).toBe(137_500);
    const labour = r.itemResults.find((i) => i.category === "LABOUR")!;
    expect(labour.markupPence).toBe(1920);
  });
});

describe("computeBreakdown — edge cases", () => {
  it("empty items produce zero totals", () => {
    const r = computeBreakdown([], referenceConfig);
    expect(r.grandTotalPence).toBe(0);
    expect(r.netSubtotalPence).toBe(0);
    expect(r.estimateProfitMarginBp).toBe(0);
  });

  it("fixed discount caps at the discounted base", () => {
    const r = computeBreakdown([item({ unitCostPence: 10_000 })], {
      ...referenceConfig,
      discountType: "FIXED",
      discountValueBp: 1_000_000, // larger than the subtotal
    });
    // base 10,000 → overhead 1,000 → contingency 550 → pre-discount 11,550
    expect(r.discountPence).toBe(11_550);
    expect(r.netSubtotalPence).toBe(0);
  });

  it("respects per-item markup override", () => {
    const r = computeBreakdown(
      [item({ category: "MATERIAL", unitCostPence: 10_000, markupBp: 2500 })],
      referenceConfig,
    );
    expect(r.markupTotalPence).toBe(2500); // not the 10% default
  });

  it("unconfirmed (AI-suggested) items count as zero until confirmed", () => {
    const r = computeBreakdown(
      [item({ category: "MATERIAL", unitCostPence: 5000, isConfirmed: false })],
      referenceConfig,
    );
    expect(r.materialSubtotalPence).toBe(0);
    expect(r.netSubtotalPence).toBe(0);
    expect(r.grandTotalPence).toBe(0);
    expect(r.itemResults[0].isConfirmed).toBe(false);
    expect(r.itemResults[0].amountPence).toBe(5000);
  });

  it("mixes confirmed and unconfirmed items correctly in totals", () => {
    const r = computeBreakdown(
      [
        item({ category: "MATERIAL", unitCostPence: 10_000, isConfirmed: true }),
        item({ category: "MATERIAL", unitCostPence: 50_000, isConfirmed: false }),
      ],
      { ...referenceConfig, vatRateBp: 0, overheadPctBp: 0, profitPctBp: 0, contingencyPctBp: 0, discountValueBp: 0 },
    );
    expect(r.materialSubtotalPence).toBe(10_000);
    expect(r.netSubtotalPence).toBe(11_000);
    expect(r.itemResults).toHaveLength(2);
  });

  it("labour prefers hours × rate over qty × unit cost", () => {
    const r = computeBreakdown(
      [
        item({
          category: "LABOUR",
          quantity: 99,
          unitCostPence: 99_00,
          labourHours: 3,
          labourRatePencePerHour: 2000,
        }),
      ],
      referenceConfig,
    );
    expect(r.labourSubtotalPence).toBe(6000); // 3 × £20, not 99 × £99
  });

  it("labour falls back to qty × unit cost when hours are absent", () => {
    const r = computeBreakdown(
      [item({ category: "LABOUR", quantity: 2, unitCostPence: 5000 })],
      referenceConfig,
    );
    expect(r.labourSubtotalPence).toBe(10_000);
  });

  it("never introduces negative totals from plain maths", () => {
    const r = computeBreakdown(
      [
        item({ category: "LABOUR", quantity: 2, labourHours: 2, labourRatePencePerHour: 1000 }),
        item({ category: "MATERIAL", unitCostPence: 1000 }),
      ],
      { ...referenceConfig, discountType: "FIXED", discountValueBp: 5000 },
    );
    expect(r.netSubtotalPence).toBeGreaterThanOrEqual(0);
  });

  it("rolls MILEAGE into the travel bucket and CAPITAL_ALLOWANCES into other", () => {
    const zeroOverheads = {
      ...referenceConfig,
      vatRateBp: 0,
      overheadPctBp: 0,
      profitPctBp: 0,
      contingencyPctBp: 0,
      discountValueBp: 0,
    };
    const r = computeBreakdown(
      [
        item({ category: "TRAVEL", quantity: 1, unitCostPence: 4000 }),
        item({ category: "MILEAGE", quantity: 100, unit: "miles", unitCostPence: 45 }),
        item({ category: "CAPITAL_ALLOWANCES", quantity: 1, unitCostPence: 20_000 }),
      ],
      zeroOverheads,
    );
    expect(r.travelSubtotalPence).toBe(4000 + 4500);
    expect(r.otherSubtotalPence).toBe(20_000);
    // Everything still lands in the base subtotal.
    expect(r.baseSubtotalPence).toBe(4000 + 4500 + 20_000);
  });
});