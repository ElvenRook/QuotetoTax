import { describe, it, expect, vi, beforeEach } from "vitest";

const dbMock = vi.hoisted(() => ({
  jobCosting: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    upsert: vi.fn(),
  },
  jobCostEntry: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    delete: vi.fn(),
  },
  jobActivity: {
    create: vi.fn(),
  },
  quotation: {
    findFirst: vi.fn(),
  },
  businessSettings: {
    findFirst: vi.fn(),
  },
  invoice: {
    create: vi.fn(),
  },
  invoiceLineItem: {
    create: vi.fn(),
  },
}));

vi.mock("@/server/db", () => ({ db: dbMock }));
vi.mock("@/server/businesses", () => ({
  getBusinessIdForOwner: vi.fn().mockResolvedValue("biz-1"),
  getBusinessWithSettings: vi.fn().mockResolvedValue({ id: "biz-1", settings: {} }),
}));

import {
  createJobCosting,
  acceptQuoteToJob,
  addCostEntry,
  getJobSummary,
  getCostSummary,
  updateJobStatus,
} from "@/server/job-costing";

beforeEach(() => {
  vi.clearAllMocks();
});

const mockJobRow = {
  id: "job-1",
  businessId: "biz-1",
  quotationId: "q-1",
  invoiceId: null,
  title: "Bathroom renovation",
  status: "PLANNING",
  startedAt: new Date(),
  completedAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  quotation: { quoteNumber: "QT-00001", client: { name: "John Smith" } },
  costEntries: [],
  invoice: null,
};

const mockCostEntry = {
  id: "ce-1",
  jobId: "job-1",
  type: "LABOUR",
  description: "Tiling work",
  amountPence: 50000n,
  date: new Date("2024-06-01"),
  category: null,
  notes: null,
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("job-costing server functions", () => {
  describe("createJobCosting", () => {
    it("creates a job from an accepted quotation", async () => {
      vi.mocked(dbMock.quotation.findFirst).mockResolvedValue({
        id: "q-1",
        title: "Bathroom renovation",
        status: "ACCEPTED",
        quoteNumber: "QT-00001",
        startDate: new Date("2026-09-01"),
      } as never);
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue(null as never);
      vi.mocked(dbMock.jobCosting.create).mockResolvedValue({
        ...mockJobRow,
        costEntries: [],
        invoice: null,
      } as never);

      const result = await createJobCosting("owner-1", "biz-1", "q-1");

      expect(result.title).toBe("Bathroom renovation");
      expect(result.status).toBe("PLANNING");
      expect(dbMock.jobCosting.create).toHaveBeenCalledOnce();
    });

    it("rejects non-ACCEPTED quotation", async () => {
      vi.mocked(dbMock.quotation.findFirst).mockResolvedValue({
        id: "q-1",
        title: "Test",
        status: "SENT",
      } as never);

      await expect(createJobCosting("owner-1", "biz-1", "q-1")).rejects.toThrow(
        "Can only create jobs from accepted quotations",
      );
    });

    it("rejects duplicate job for same quotation", async () => {
      vi.mocked(dbMock.quotation.findFirst).mockResolvedValue({
        id: "q-1",
        title: "Test",
        status: "ACCEPTED",
        startDate: new Date("2026-09-01"),
      } as never);
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({ id: "existing-job" } as never);

      await expect(createJobCosting("owner-1", "biz-1", "q-1")).rejects.toThrow(
        "Job already exists for this quotation",
      );
    });

    it("rejects a quotation with no estimated start date", async () => {
      vi.mocked(dbMock.quotation.findFirst).mockResolvedValue({
        id: "q-1",
        title: "Test",
        status: "ACCEPTED",
        startDate: null,
      } as never);
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue(null as never);

      await expect(createJobCosting("owner-1", "biz-1", "q-1")).rejects.toThrow(
        "An estimated start date is required",
      );
      expect(dbMock.jobCosting.create).not.toHaveBeenCalled();
    });
  });

  describe("acceptQuoteToJob", () => {
    it("rejects a quotation with no estimated start date", async () => {
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue(null as never);
      vi.mocked(dbMock.quotation.findFirst).mockResolvedValue({
        id: "q-1",
        title: "Test",
        status: "ACCEPTED",
        startDate: null,
        lineItems: [],
      } as never);

      await expect(acceptQuoteToJob("biz-1", "q-1")).rejects.toThrow(
        "An estimated start date is required",
      );
      expect(dbMock.jobCosting.create).not.toHaveBeenCalled();
    });
  });

  describe("addCostEntry", () => {
    it("adds a cost entry with valid data", async () => {
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({ id: "job-1" } as never);
      vi.mocked(dbMock.jobCostEntry.create).mockResolvedValue(mockCostEntry as never);

      const result = await addCostEntry("owner-1", "biz-1", "job-1", {
        type: "LABOUR",
        description: "Tiling work",
        amountPence: 50000,
        date: new Date("2024-06-01"),
      });

      expect(result.type).toBe("LABOUR");
      expect(result.amountPence).toBe(50000);
    });

    it("rejects invalid cost type", async () => {
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({ id: "job-1" } as never);

      await expect(
        addCostEntry("owner-1", "biz-1", "job-1", {
          type: "INVALID",
          description: "Test",
          amountPence: 1000,
        }),
      ).rejects.toThrow("Invalid cost type");
    });

    it("rejects zero amount", async () => {
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({ id: "job-1" } as never);

      await expect(
        addCostEntry("owner-1", "biz-1", "job-1", {
          type: "LABOUR",
          description: "Test",
          amountPence: 0,
        }),
      ).rejects.toThrow("Amount must be positive");
    });

    it("accepts assetId for equipment costs", async () => {
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({ id: "job-1" } as never);
      vi.mocked(dbMock.jobCostEntry.create).mockResolvedValue(mockCostEntry as never);

      await addCostEntry("owner-1", "biz-1", "job-1", {
        type: "EQUIPMENT",
        description: "Drill rental",
        amountPence: 5000,
        assetId: "asset-1",
      });

      const createData = dbMock.jobCostEntry.create.mock.calls[0][0].data;
      expect(createData.assetId).toBe("asset-1");
    });
  });

  describe("getJobSummary", () => {
    it("computes aggregate statistics", async () => {
      vi.mocked(dbMock.jobCosting.findMany).mockResolvedValue([
        {
          ...mockJobRow,
          status: "INVOICED",
          costEntries: [{ amountPence: 50000n }],
          invoice: { grandTotalPence: 80000n },
        },
        {
          ...mockJobRow,
          id: "job-2",
          status: "COMPLETED",
          costEntries: [{ amountPence: 30000n }],
          invoice: null,
        },
      ] as never);

      const result = await getJobSummary("owner-1");

      expect(result.totalJobs).toBe(2);
      expect(result.totalCostsPence).toBe(80000);
      expect(result.totalRevenuePence).toBe(80000);
      expect(result.byStatus["INVOICED"]).toBe(1);
      expect(result.byStatus["COMPLETED"]).toBe(1);
    });
  });

  describe("getCostSummary", () => {
    it("aggregates costs by type", async () => {
      vi.mocked(dbMock.jobCostEntry.findMany).mockResolvedValue([
        { type: "LABOUR", amountPence: 50000n },
        { type: "LABOUR", amountPence: 30000n },
        { type: "MATERIAL", amountPence: 20000n },
        { type: "EQUIPMENT", amountPence: 10000n },
      ] as never);

      const result = await getCostSummary("owner-1");

      expect(result.totalPence).toBe(110000);
      expect(result.costByType["LABOUR"]).toBe(80000);
      expect(result.costByType["MATERIAL"]).toBe(20000);
      expect(result.costByType["EQUIPMENT"]).toBe(10000);
    });

    it("returns empty when no cost entries exist", async () => {
      vi.mocked(dbMock.jobCostEntry.findMany).mockResolvedValue([] as never);

      const result = await getCostSummary("owner-1");

      expect(result.totalPence).toBe(0);
      expect(Object.keys(result.costByType)).toHaveLength(0);
    });
  });

  describe("updateJobStatus", () => {
    it("updates status and sets completedAt", async () => {
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({
        ...mockJobRow,
        completedAt: null,
      } as never);
      vi.mocked(dbMock.jobCosting.update).mockResolvedValue({
        ...mockJobRow,
        status: "COMPLETED",
        completedAt: new Date(),
      } as never);

      const result = await updateJobStatus("owner-1", "biz-1", "job-1", "COMPLETED");

      expect(result.status).toBe("COMPLETED");
      expect(dbMock.jobCosting.update).toHaveBeenCalledOnce();
    });

    it("rejects invalid status", async () => {
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue(mockJobRow as never);

      await expect(
        updateJobStatus("owner-1", "biz-1", "job-1", "INVALID"),
      ).rejects.toThrow("Invalid status");
    });
  });
});
