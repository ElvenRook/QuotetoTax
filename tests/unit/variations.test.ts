import { describe, expect, it } from "vitest";
import {
  VARIATION_STATUSES,
  VARIATION_TRANSITIONS,
  VARIATION_STATUS_LABELS,
  canTransitionVariation,
  canEditVariation,
  isVariationTerminal,
  variationLineDescription,
  variationStatusChipClasses,
  projectVariationImpact,
} from "@/lib/variations";
import { calcConfigFromQuote, calcInputsFromItems } from "@/server/quote-calc";
import type { CalcConfig, CalcLineItemInput } from "@/lib/calc/types";
import type { DiscountType, LineItemCategory } from "@prisma/client";

const BASE_CONFIG: CalcConfig = {
  vatRateBp: 2000,
  labourMarkupBp: 0,
  materialMarkupBp: 0,
  overheadPctBp: 0,
  profitPctBp: 0,
  contingencyPctBp: 0,
  discountType: "PERCENT" as DiscountType,
  discountValueBp: 0,
};

function otherItem(unitCostPence: number): CalcLineItemInput {
  return {
    category: "OTHER" as LineItemCategory,
    quantity: 1,
    unit: "",
    unitCostPence,
    labourHours: null,
    labourRatePencePerHour: null,
    markupBp: null,
    isConfirmed: true,
  };
}

describe("variation status machine", () => {
  it("allows only the designed transitions", () => {
    expect(canTransitionVariation("DRAFT", "SENT")).toBe(true);
    expect(canTransitionVariation("SENT", "APPROVED")).toBe(true);
    expect(canTransitionVariation("SENT", "DECLINED")).toBe(true);
    expect(canTransitionVariation("SENT", "DRAFT")).toBe(true); // revoke link

    expect(canTransitionVariation("DRAFT", "APPROVED")).toBe(false);
    expect(canTransitionVariation("DRAFT", "DECLINED")).toBe(false);
    expect(canTransitionVariation("APPROVED", "DECLINED")).toBe(false);
    expect(canTransitionVariation("APPROVED", "DRAFT")).toBe(false);
    expect(canTransitionVariation("DECLINED", "APPROVED")).toBe(false);
    expect(canTransitionVariation("DECLINED", "SENT")).toBe(false);
  });

  it("treats APPROVED and DECLINED as terminal", () => {
    expect(isVariationTerminal("APPROVED")).toBe(true);
    expect(isVariationTerminal("DECLINED")).toBe(true);
    expect(isVariationTerminal("DRAFT")).toBe(false);
    expect(isVariationTerminal("SENT")).toBe(false);
    expect(VARIATION_TRANSITIONS.APPROVED).toHaveLength(0);
    expect(VARIATION_TRANSITIONS.DECLINED).toHaveLength(0);
  });

  it("allows edits only in DRAFT", () => {
    expect(canEditVariation("DRAFT")).toBe(true);
    for (const status of ["SENT", "APPROVED", "DECLINED"] as const) {
      expect(canEditVariation(status)).toBe(false);
    }
  });

  it("labels and chips cover every status", () => {
    for (const status of VARIATION_STATUSES) {
      expect(VARIATION_STATUS_LABELS[status]).toBeTruthy();
      expect(variationStatusChipClasses(status)).toMatch(/bg-/);
    }
  });
});

describe("variationLineDescription", () => {
  it("prefixes the provenance marker exactly once", () => {
    expect(variationLineDescription("Add outdoor socket")).toBe(
      "Variation: Add outdoor socket",
    );
    expect(variationLineDescription("Variation: Already marked")).toBe(
      "Variation: Already marked",
    );
    expect(variationLineDescription("variation: lowercase marked")).toBe(
      "variation: lowercase marked",
    );
    expect(variationLineDescription("   ")).toBe("Variation");
  });
});

describe("projectVariationImpact", () => {
  it("projects VAT correctly for a bare variation on an empty contract", () => {
    const p = projectVariationImpact(BASE_CONFIG, [], [otherItem(100_000)]);
    expect(p.beforeGrandTotalPence).toBe(0);
    expect(p.afterGrandTotalPence).toBe(120_000); // 100_000 + 20% VAT
    expect(p.netDeltaPence).toBe(100_000);
    expect(p.vatDeltaPence).toBe(20_000);
    expect(p.grandDeltaPence).toBe(120_000);
  });

  it("delta is independent of the existing contract size", () => {
    const before = [otherItem(200_000)];
    const after = [otherItem(200_000), otherItem(100_000)];
    const p = projectVariationImpact(BASE_CONFIG, before, after);
    expect(p.beforeGrandTotalPence).toBe(240_000);
    expect(p.afterGrandTotalPence).toBe(360_000);
    expect(p.grandDeltaPence).toBe(120_000);
  });

  it("applies the parent quote's category markup to the candidate line", () => {
    const config: CalcConfig = { ...BASE_CONFIG, materialMarkupBp: 1000 };
    const material: CalcLineItemInput = { ...otherItem(100_000), category: "MATERIAL" };
    const p = projectVariationImpact(config, [], [material]);
    // 100_000 + 10% markup = 110_000 net, +20% VAT = 132_000 grand
    expect(p.netDeltaPence).toBe(110_000);
    expect(p.vatDeltaPence).toBe(22_000);
    expect(p.grandDeltaPence).toBe(132_000);
  });

  it("carries overhead, profit and contingency into the delta", () => {
    const config: CalcConfig = {
      ...BASE_CONFIG,
      overheadPctBp: 1000, // 10%
      profitPctBp: 500, // 5%
    };
    const p = projectVariationImpact(config, [], [otherItem(100_000)]);
    // 100_000 → +10% overhead = 110_000 → +5% profit = 115_500 → +20% VAT
    expect(p.netDeltaPence).toBe(115_500);
    expect(p.vatDeltaPence).toBe(23_100);
    expect(p.grandDeltaPence).toBe(138_600);
  });

  it("excludes unconfirmed lines from both sides", () => {
    const unconfirmed: CalcLineItemInput = { ...otherItem(500_000), isConfirmed: false };
    const p = projectVariationImpact(BASE_CONFIG, [unconfirmed], [unconfirmed, otherItem(100_000)]);
    expect(p.beforeGrandTotalPence).toBe(0);
    expect(p.grandDeltaPence).toBe(120_000);
  });
});

describe("quote-calc mappers (writer/projection single source of truth)", () => {
  it("maps quote pricing config to CalcConfig field-for-field", () => {
    const config = calcConfigFromQuote({
      vatRateBp: 2000,
      labourMarkupBp: 2500,
      materialMarkupBp: 1500,
      overheadPctBp: 1000,
      profitPctBp: 500,
      contingencyPctBp: 300,
      discountType: "FIXED" as DiscountType,
      discountValueBp: 5000,
    });
    expect(config).toEqual({
      vatRateBp: 2000,
      labourMarkupBp: 2500,
      materialMarkupBp: 1500,
      overheadPctBp: 1000,
      profitPctBp: 500,
      contingencyPctBp: 300,
      discountType: "FIXED",
      discountValueBp: 5000,
    });
  });

  it("maps line items with BigInt → number at the boundary", () => {
    const [mapped] = calcInputsFromItems([
      {
        category: "MATERIAL" as LineItemCategory,
        quantity: 2,
        unit: "m",
        unitCostPence: 1_234n,
        labourHours: 1.5,
        labourRatePencePerHour: 4_500n,
        markupBp: null,
        isConfirmed: true,
      },
      {
        category: "OTHER" as LineItemCategory,
        quantity: 1,
        unit: "",
        unitCostPence: null,
        labourHours: null,
        labourRatePencePerHour: null,
        markupBp: null,
        isConfirmed: false,
      },
    ]);
    expect(mapped.unitCostPence).toBe(1_234);
    expect(mapped.labourRatePencePerHour).toBe(4_500);
    expect(mapped.markupBp).toBeNull();
    expect(mapped.isConfirmed).toBe(true);

    const [second] = calcInputsFromItems([
      {
        category: "OTHER" as LineItemCategory,
        quantity: 1,
        unit: "",
        unitCostPence: null,
        labourHours: null,
        labourRatePencePerHour: null,
        markupBp: null,
        isConfirmed: false,
      },
    ]);
    expect(second.unitCostPence).toBeNull();
    expect(second.isConfirmed).toBe(false);
  });
});
