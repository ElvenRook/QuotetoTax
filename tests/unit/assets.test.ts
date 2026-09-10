import { describe, it, expect, vi, beforeEach } from "vitest";

const dbMock = vi.hoisted(() => ({
  business: {
    findUnique: vi.fn().mockResolvedValue({ id: "biz-1", organizationId: "org-1" }),
  },
  asset: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
  },
  jobAsset: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    delete: vi.fn(),
  },
  jobCosting: {
    findFirst: vi.fn(),
  },
}));

vi.mock("@/server/db", () => ({ db: dbMock }));
vi.mock("@/server/businesses", () => ({
  getBusinessIdForOwner: vi.fn().mockResolvedValue("biz-1"),
  getBusinessWithSettings: vi.fn().mockResolvedValue({ id: "biz-1", settings: {} }),
}));

import {
  createAsset,
  listAssets,
  retireAsset,
  assignAssetToJob,
  unassignAssetFromJob,
  listAvailableAssets,
} from "@/server/assets";

beforeEach(() => {
  vi.clearAllMocks();
});

const mockAssetRow = {
  id: "asset-1",
  businessId: "biz-1",
  name: "Power Drill",
  description: "Cordless drill",
  purchaseDate: new Date("2024-01-15"),
  purchaseCostPence: 15000n,
  depreciationMethod: "STRAIGHT_LINE",
  usefulLifeMonths: 60,
  status: "ACTIVE",
  createdAt: new Date("2024-01-15"),
  updatedAt: new Date("2024-01-15"),
};

describe("asset server functions", () => {
  describe("createAsset", () => {
    it("creates an asset with valid data", async () => {
      vi.mocked(dbMock.asset.create).mockResolvedValue(mockAssetRow as never);

      const result = await createAsset("owner-1", "biz-1", {
        name: "Power Drill",
        purchaseCostPence: 15000,
        purchaseDate: new Date("2024-01-15"),
      });

      expect(result.name).toBe("Power Drill");
      expect(result.purchaseCostPence).toBe(15000);
      expect(result.status).toBe("ACTIVE");
      expect(dbMock.asset.create).toHaveBeenCalledOnce();
    });

    it("rejects zero cost", async () => {
      await expect(
        createAsset("owner-1", "biz-1", { name: "Test", purchaseCostPence: 0 }),
      ).rejects.toThrow("Purchase cost must be positive");
    });

    it("rejects invalid depreciation method", async () => {
      await expect(
        createAsset("owner-1", "biz-1", {
          name: "Test",
          purchaseCostPence: 1000,
          depreciationMethod: "INVALID",
        }),
      ).rejects.toThrow("Invalid depreciation method");
    });
  });

  describe("listAssets", () => {
    it("returns all assets for a business", async () => {
      vi.mocked(dbMock.asset.findMany).mockResolvedValue([mockAssetRow] as never);

      const result = await listAssets("owner-1", "biz-1");

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe("Power Drill");
    });

    it("filters by status", async () => {
      vi.mocked(dbMock.asset.findMany).mockResolvedValue([] as never);

      await listAssets("owner-1", "biz-1", { status: "RETIRED" });

      const where = dbMock.asset.findMany.mock.calls[0][0].where;
      expect(where.status).toBe("RETIRED");
    });
  });

  describe("retireAsset", () => {
    it("retires an active asset", async () => {
      vi.mocked(dbMock.asset.findFirst).mockResolvedValue({
        ...mockAssetRow,
        jobAssets: [],
      } as never);
      vi.mocked(dbMock.asset.update).mockResolvedValue({
        ...mockAssetRow,
        status: "RETIRED",
      } as never);

      const result = await retireAsset("owner-1", "biz-1", "asset-1");

      expect(result.status).toBe("RETIRED");
      expect(dbMock.asset.update).toHaveBeenCalledOnce();
    });

    it("rejects retiring an asset assigned to active job", async () => {
      vi.mocked(dbMock.asset.findFirst).mockResolvedValue({
        ...mockAssetRow,
        jobAssets: [{ id: "ja-1" }],
      } as never);

      await expect(retireAsset("owner-1", "biz-1", "asset-1")).rejects.toThrow(
        "Cannot retire an asset that is assigned to an active job",
      );
    });
  });

  describe("assignAssetToJob", () => {
    it("assigns an active asset to a job", async () => {
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({ id: "job-1" } as never);
      vi.mocked(dbMock.asset.findFirst).mockResolvedValue(mockAssetRow as never);
      vi.mocked(dbMock.jobAsset.findFirst).mockResolvedValue(null as never);
      vi.mocked(dbMock.jobAsset.create).mockResolvedValue({
        id: "ja-1",
        jobId: "job-1",
        assetId: "asset-1",
        assignedAt: new Date(),
        returnedAt: null,
        asset: mockAssetRow,
      } as never);

      const result = await assignAssetToJob("owner-1", "biz-1", "job-1", "asset-1");

      expect(result.jobId).toBe("job-1");
      expect(result.assetId).toBe("asset-1");
      expect(dbMock.jobAsset.create).toHaveBeenCalledOnce();
    });

    it("rejects assigning already assigned asset", async () => {
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({ id: "job-1" } as never);
      vi.mocked(dbMock.asset.findFirst).mockResolvedValue(mockAssetRow as never);
      vi.mocked(dbMock.jobAsset.findFirst).mockResolvedValue({ id: "existing" } as never);

      await expect(
        assignAssetToJob("owner-1", "biz-1", "job-1", "asset-1"),
      ).rejects.toThrow("Asset is already assigned to this job");
    });

    it("rejects assigning inactive asset", async () => {
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({ id: "job-1" } as never);
      vi.mocked(dbMock.asset.findFirst).mockResolvedValue({
        ...mockAssetRow,
        status: "RETIRED",
      } as never);

      await expect(
        assignAssetToJob("owner-1", "biz-1", "job-1", "asset-1"),
      ).rejects.toThrow("Can only assign active assets");
    });
  });

  describe("unassignAssetFromJob", () => {
    it("removes an asset assignment", async () => {
      vi.mocked(dbMock.jobAsset.findFirst).mockResolvedValue({ id: "ja-1" } as never);
      vi.mocked(dbMock.jobAsset.delete).mockResolvedValue({ id: "ja-1" } as never);

      await unassignAssetFromJob("owner-1", "biz-1", "job-1", "asset-1");

      expect(dbMock.jobAsset.delete).toHaveBeenCalledOnce();
    });

    it("rejects if assignment not found", async () => {
      vi.mocked(dbMock.jobAsset.findFirst).mockResolvedValue(null as never);

      await expect(
        unassignAssetFromJob("owner-1", "biz-1", "job-1", "asset-1"),
      ).rejects.toThrow("Asset assignment not found");
    });
  });

  describe("listAvailableAssets", () => {
    it("excludes already assigned assets", async () => {
      vi.mocked(dbMock.jobAsset.findMany).mockResolvedValue([{ assetId: "asset-1" }] as never);
      vi.mocked(dbMock.asset.findMany).mockResolvedValue([
        { ...mockAssetRow, id: "asset-2" },
      ] as never);

      const result = await listAvailableAssets("owner-1", "biz-1", "job-1");

      expect(result).toHaveLength(1);
      expect(result[0].id).toBe("asset-2");
    });

    it("returns all active assets when none assigned", async () => {
      vi.mocked(dbMock.jobAsset.findMany).mockResolvedValue([] as never);
      vi.mocked(dbMock.asset.findMany).mockResolvedValue([mockAssetRow] as never);

      const result = await listAvailableAssets("owner-1", "biz-1", "job-1");

      expect(result).toHaveLength(1);
    });
  });
});
