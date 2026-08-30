import { describe, expect, it } from "vitest";
import { distributeInvoiceIncome, mergeCategoryDistributions } from "@/lib/calc/quarterly";

describe("distributeInvoiceIncome", () => {
  it("returns full amount as uncategorised when no line items", () => {
    const result = distributeInvoiceIncome(100_00, [], []);
    expect(result).toEqual([{ hmrcCategoryId: null, amountPence: 100_00 }]);
  });

  it("returns full amount as uncategorised when line items have no totals", () => {
    const result = distributeInvoiceIncome(100_00, [
      { category: "LABOUR", totalPence: null },
      { category: "MATERIAL", totalPence: 0 },
    ], []);
    expect(result).toEqual([{ hmrcCategoryId: null, amountPence: 100_00 }]);
  });

  it("distributes proportionally across mapped categories", () => {
    const lineItems = [
      { category: "LABOUR", totalPence: 60_00 },   // 60%
      { category: "MATERIAL", totalPence: 40_00 },  // 40%
    ];
    const mappings = [
      { lineItemCategoryId: "LABOUR", hmrcCategoryId: "staff" },
      { lineItemCategoryId: "MATERIAL", hmrcCategoryId: "materials" },
    ];

    const result = distributeInvoiceIncome(100_00, lineItems, mappings);
    expect(result).toHaveLength(2);

    const labour = result.find((r) => r.hmrcCategoryId === "staff");
    const material = result.find((r) => r.hmrcCategoryId === "materials");
    expect(labour?.amountPence).toBe(60_00);
    expect(material?.amountPence).toBe(40_00);
  });

  it("routes unmapped categories to uncategorised", () => {
    const lineItems = [
      { category: "LABOUR", totalPence: 50_00 },
      { category: "OTHER", totalPence: 50_00 },
    ];
    const mappings = [
      { lineItemCategoryId: "LABOUR", hmrcCategoryId: "staff" },
      // OTHER is not mapped
    ];

    const result = distributeInvoiceIncome(100_00, lineItems, mappings);
    const staff = result.find((r) => r.hmrcCategoryId === "staff");
    const uncategorised = result.find((r) => r.hmrcCategoryId === null);
    expect(staff?.amountPence).toBe(50_00);
    expect(uncategorised?.amountPence).toBe(50_00);
  });

  it("handles single line item correctly", () => {
    const result = distributeInvoiceIncome(75_00, [
      { category: "LABOUR", totalPence: 75_00 },
    ], [
      { lineItemCategoryId: "LABOUR", hmrcCategoryId: "staff" },
    ]);
    expect(result).toEqual([{ hmrcCategoryId: "staff", amountPence: 75_00 }]);
  });

  it("rounds correctly with odd totals", () => {
    const lineItems = [
      { category: "LABOUR", totalPence: 33_33 },   // 1/3
      { category: "MATERIAL", totalPence: 66_67 },  // 2/3
    ];
    const mappings = [
      { lineItemCategoryId: "LABOUR", hmrcCategoryId: "s" },
      { lineItemCategoryId: "MATERIAL", hmrcCategoryId: "m" },
    ];

    const result = distributeInvoiceIncome(100_00, lineItems, mappings);
    const total = result.reduce((s, r) => s + r.amountPence, 0);
    // Total must equal the invoice total exactly (rounding remainder absorbed)
    expect(total).toBe(100_00);
  });

  it("handles zero-value line items by skipping them", () => {
    const lineItems = [
      { category: "LABOUR", totalPence: 0 },
      { category: "MATERIAL", totalPence: 100_00 },
    ];
    const mappings = [
      { lineItemCategoryId: "LABOUR", hmrcCategoryId: "s" },
      { lineItemCategoryId: "MATERIAL", hmrcCategoryId: "m" },
    ];

    const result = distributeInvoiceIncome(100_00, lineItems, mappings);
    expect(result).toEqual([{ hmrcCategoryId: "m", amountPence: 100_00 }]);
  });
});

describe("mergeCategoryDistributions", () => {
  it("merges multiple distributions by category", () => {
    const d1 = [
      { hmrcCategoryId: "staff", amountPence: 50_00 },
      { hmrcCategoryId: null, amountPence: 10_00 },
    ];
    const d2 = [
      { hmrcCategoryId: "staff", amountPence: 30_00 },
      { hmrcCategoryId: "materials", amountPence: 20_00 },
    ];

    const result = mergeCategoryDistributions([d1, d2]);
    expect(result).toHaveLength(3);

    const staff = result.find((r) => r.hmrcCategoryId === "staff");
    expect(staff?.amountPence).toBe(80_00);

    const materials = result.find((r) => r.hmrcCategoryId === "materials");
    expect(materials?.amountPence).toBe(20_00);

    const uncategorised = result.find((r) => r.hmrcCategoryCode === "uncategorised");
    expect(uncategorised?.amountPence).toBe(10_00);
  });

  it("returns empty array for empty input", () => {
    expect(mergeCategoryDistributions([])).toEqual([]);
  });

  it("filters out zero amounts", () => {
    const result = mergeCategoryDistributions([
      [{ hmrcCategoryId: "staff", amountPence: 0 }],
    ]);
    expect(result).toEqual([]);
  });

  it("handles single distribution", () => {
    const result = mergeCategoryDistributions([
      [{ hmrcCategoryId: "staff", amountPence: 50_00 }],
    ]);
    expect(result).toEqual([
      { hmrcCategoryId: "staff", hmrcCategoryName: "", hmrcCategoryCode: "", amountPence: 50_00 },
    ]);
  });
});
