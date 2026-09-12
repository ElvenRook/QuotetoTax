import { describe, it, expect, vi, beforeEach } from "vitest";

const dbMock = vi.hoisted(() => ({
  jobCosting: {
    findFirst: vi.fn(),
  },
}));

vi.mock("@/server/db", () => ({ db: dbMock }));

import { getCostComparison } from "@/server/job-costing";

beforeEach(() => {
  vi.clearAllMocks();
});

const mockJob = {
  id: "job-1",
  businessId: "biz-1",
  quotationId: "q-1",
  quotation: {
    quoteNumber: "QT-00001",
    lineItems: [
      { description: "Bricks", category: "MATERIAL", totalPence: 50000n, isConfirmed: true, sortOrder: 0 },
      { description: "Tiling labour", category: "LABOUR", totalPence: 30000n, isConfirmed: true, sortOrder: 1 },
      { description: "Optional extra", category: "OTHER", totalPence: 10000n, isConfirmed: false, sortOrder: 2 },
    ],
  },
  costEntries: [
    { category: "MATERIAL", type: "MATERIAL", amountPence: 55000n },
    { category: "LABOUR", type: "LABOUR", amountPence: 28000n },
  ],
};

describe("getCostComparison", () => {
  it("returns comparison data with correct variance", async () => {
    vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue(mockJob as never);

    const result = await getCostComparison("biz-1", "job-1");

    expect(result.jobId).toBe("job-1");
    expect(result.quotationNumber).toBe("QT-00001");
    expect(result.totalEstimatedPence).toBe(80000); // 50000 + 30000 (confirmed only)
    expect(result.totalActualPence).toBe(83000); // 55000 + 28000
    expect(result.totalVariancePence).toBe(3000); // 83000 - 80000

    const material = result.categories.find(c => c.category === "MATERIAL");
    expect(material).toBeDefined();
    expect(material!.estimatedPence).toBe(50000);
    expect(material!.actualPence).toBe(55000);
    expect(material!.variancePence).toBe(5000);
    expect(material!.status).toBe("over");

    const labour = result.categories.find(c => c.category === "LABOUR");
    expect(labour).toBeDefined();
    expect(labour!.estimatedPence).toBe(30000);
    expect(labour!.actualPence).toBe(28000);
    expect(labour!.variancePence).toBe(-2000);
    expect(labour!.status).toBe("under");
  });

  it("excludes unconfirmed line items from estimates", async () => {
    vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue(mockJob as never);

    const result = await getCostComparison("biz-1", "job-1");

    // "Optional extra" (OTHER, 10000, isConfirmed=false) should not be in estimates
    const other = result.categories.find(c => c.category === "OTHER");
    // OTHER only appears if there's an actual entry for it
    if (other) {
      expect(other.estimatedPence).toBe(0);
      expect(other.status).toBe("no_estimate");
    }
  });

  it("handles no quotation line items", async () => {
    vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({
      ...mockJob,
      quotation: { quoteNumber: "QT-001", lineItems: [] },
    } as never);

    const result = await getCostComparison("biz-1", "job-1");

    expect(result.totalEstimatedPence).toBe(0);
    expect(result.totalActualPence).toBe(83000);
    expect(result.categories.every(c => c.status === "no_estimate" || c.status === "on_budget")).toBe(true);
  });

  it("handles no cost entries", async () => {
    vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({
      ...mockJob,
      costEntries: [],
    } as never);

    const result = await getCostComparison("biz-1", "job-1");

    expect(result.totalEstimatedPence).toBe(80000);
    expect(result.totalActualPence).toBe(0);
    expect(result.totalVariancePence).toBe(-80000);
  });

  it("handles on-budget categories", async () => {
    vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({
      ...mockJob,
      costEntries: [
        { category: "MATERIAL", type: "MATERIAL", amountPence: 50000n },
      ],
    } as never);

    const result = await getCostComparison("biz-1", "job-1");

    const material = result.categories.find(c => c.category === "MATERIAL");
    expect(material!.variancePence).toBe(0);
    expect(material!.status).toBe("on_budget");
  });

  it("handles category with actual but no estimate", async () => {
    vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({
      ...mockJob,
      quotation: { quoteNumber: "QT-001", lineItems: [] },
      costEntries: [
        { category: "EQUIPMENT", type: "EQUIPMENT", amountPence: 5000n },
      ],
    } as never);

    const result = await getCostComparison("biz-1", "job-1");

    const equip = result.categories.find(c => c.category === "EQUIPMENT");
    expect(equip).toBeDefined();
    expect(equip!.estimatedPence).toBe(0);
    expect(equip!.actualPence).toBe(5000);
    expect(equip!.status).toBe("no_estimate");
  });

  it("throws for non-existent job", async () => {
    vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue(null as never);

    await expect(getCostComparison("biz-1", "job-missing")).rejects.toThrow("Job not found");
  });

  it("sorts categories with actuals first, then by variance magnitude", async () => {
    vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({
      ...mockJob,
      costEntries: [
        { category: "MATERIAL", type: "MATERIAL", amountPence: 55000n },
        { category: "LABOUR", type: "LABOUR", amountPence: 28000n },
        { category: "TRAVEL", type: "TRAVEL", amountPence: 2000n },
      ],
    } as never);

    const result = await getCostComparison("biz-1", "job-1");

    // Categories with actuals should come first
    const withActuals = result.categories.filter(c => c.actualPence > 0);
    expect(withActuals.length).toBeGreaterThanOrEqual(3);

    // Within actuals, sorted by absolute variance descending
    if (withActuals.length >= 2) {
      expect(Math.abs(withActuals[0].variancePence)).toBeGreaterThanOrEqual(
        Math.abs(withActuals[1].variancePence),
      );
    }
  });
});
