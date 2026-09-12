import { describe, it, expect, vi, beforeEach } from "vitest";

const dbMock = vi.hoisted(() => ({
  supplier: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  purchaseOrder: {
    findFirst: vi.fn(),
    count: vi.fn(),
  },
}));

vi.mock("@/server/db", () => ({ db: dbMock }));

import {
  createSupplier,
  getSupplier,
  listSuppliers,
  updateSupplier,
  deleteSupplier,
} from "@/server/suppliers";

beforeEach(() => {
  vi.clearAllMocks();
});

const mockSupplier = {
  id: "sup-1",
  businessId: "biz-1",
  name: "BuildMart",
  contactName: "Jane Doe",
  email: "jane@buildmart.com",
  phone: "+441234567890",
  addressLine1: "123 Builder Street",
  addressLine2: null,
  city: null,
  county: null,
  postcode: null,
  website: null,
  vatNumber: null,
  notes: "Preferred supplier",
  createdAt: new Date(),
  updatedAt: new Date(),
};

describe("suppliers server functions", () => {
  describe("createSupplier", () => {
    it("creates a supplier with valid data", async () => {
      vi.mocked(dbMock.supplier.create).mockResolvedValue(mockSupplier as never);

      const result = await createSupplier("biz-1", {
        name: "BuildMart",
        contactName: "Jane Doe",
        email: "jane@buildmart.com",
      });

      expect(result.name).toBe("BuildMart");
      expect(result.email).toBe("jane@buildmart.com");
      expect(dbMock.supplier.create).toHaveBeenCalledOnce();
    });

    it("rejects empty name", async () => {
      await expect(
        createSupplier("biz-1", { name: "" }),
      ).rejects.toThrow("Supplier name is required");
    });
  });

  describe("getSupplier", () => {
    it("returns a supplier by id", async () => {
      vi.mocked(dbMock.supplier.findFirst).mockResolvedValue(mockSupplier as never);

      const result = await getSupplier("biz-1", "sup-1");

      expect(result).not.toBeNull();
      expect(result!.id).toBe("sup-1");
      expect(result!.name).toBe("BuildMart");
    });

    it("returns null for non-existent supplier", async () => {
      vi.mocked(dbMock.supplier.findFirst).mockResolvedValue(null as never);

      const result = await getSupplier("biz-1", "sup-missing");

      expect(result).toBeNull();
    });
  });

  describe("listSuppliers", () => {
    it("lists all suppliers for a business", async () => {
      vi.mocked(dbMock.supplier.findMany).mockResolvedValue([mockSupplier] as never);

      const result = await listSuppliers("biz-1");

      expect(result).toHaveLength(1);
      expect(result[0].name).toBe("BuildMart");
    });
  });

  describe("updateSupplier", () => {
    it("updates supplier fields", async () => {
      vi.mocked(dbMock.supplier.findFirst).mockResolvedValue(mockSupplier as never);
      vi.mocked(dbMock.supplier.update).mockResolvedValue({ ...mockSupplier, name: "BuildMart UK" } as never);

      const result = await updateSupplier("biz-1", "sup-1", {
        name: "BuildMart UK",
      });

      expect(result.name).toBe("BuildMart UK");
    });

    it("rejects updating non-existent supplier", async () => {
      vi.mocked(dbMock.supplier.findFirst).mockResolvedValue(null);

      await expect(
        updateSupplier("biz-1", "sup-missing", { name: "Test" }),
      ).rejects.toThrow("Supplier not found");
    });
  });

  describe("deleteSupplier", () => {
    it("deletes a supplier with no POs", async () => {
      vi.mocked(dbMock.supplier.findFirst).mockResolvedValue(mockSupplier as never);
      vi.mocked(dbMock.purchaseOrder.count).mockResolvedValue(0);

      await deleteSupplier("biz-1", "sup-1");

      expect(dbMock.supplier.delete).toHaveBeenCalledOnce();
    });

    it("rejects deleting supplier with existing POs", async () => {
      vi.mocked(dbMock.supplier.findFirst).mockResolvedValue(mockSupplier as never);
      vi.mocked(dbMock.purchaseOrder.count).mockResolvedValue(3);

      await expect(
        deleteSupplier("biz-1", "sup-1"),
      ).rejects.toThrow("Cannot delete supplier");
    });

    it("rejects deleting non-existent supplier", async () => {
      vi.mocked(dbMock.supplier.findFirst).mockResolvedValue(null as never);

      await expect(
        deleteSupplier("biz-1", "sup-missing"),
      ).rejects.toThrow("Supplier not found");
    });
  });
});
