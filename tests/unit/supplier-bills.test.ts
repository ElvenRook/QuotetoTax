import { describe, it, expect, vi, beforeEach } from "vitest";

// M-03 — supplier-bill supplierId/poId/jobId tenant validation.

const dbMock = vi.hoisted(() => ({
  supplier: { findFirst: vi.fn() },
  purchaseOrder: { findFirst: vi.fn() },
  jobCosting: { findFirst: vi.fn() },
  supplierBill: { findFirst: vi.fn(), create: vi.fn(), update: vi.fn() },
  business: { findUnique: vi.fn() },
}));
vi.mock("@/server/db", () => ({ db: dbMock }));

import { createSupplierBill, updateSupplierBill } from "@/server/supplier-bills";

beforeEach(() => {
  vi.clearAllMocks();
});

const existingBill = {
  id: "bill-1",
  businessId: "biz-1",
  supplierId: null,
  billNumber: "BILL-001",
  status: "RECEIVED",
  supplierVatNumber: null,
  isVatRegistered: true,
  dateIssued: new Date("2026-09-01"),
  dateReceived: null,
  datePaid: null,
  subtotalPence: 10000n,
  vatAmountPence: 2000n,
  totalPence: 12000n,
  notes: null,
  poId: null,
  jobId: null,
  supplier: null,
  lineItems: [],
  createdAt: new Date("2026-09-01"),
  updatedAt: new Date("2026-09-01"),
};

describe("updateSupplierBill — FK tenant validation (M-03)", () => {
  it("rejects a supplierId that does not belong to the business", async () => {
    vi.mocked(dbMock.supplierBill.findFirst).mockResolvedValue(existingBill as never);
    vi.mocked(dbMock.supplier.findFirst).mockResolvedValue(null as never);

    await expect(
      updateSupplierBill("biz-1", "bill-1", { supplierId: "foreign-supplier" }),
    ).rejects.toThrow("Supplier not found");
    expect(dbMock.supplier.findFirst).toHaveBeenCalledWith({
      where: { id: "foreign-supplier", businessId: "biz-1" },
    });
    expect(dbMock.supplierBill.update).not.toHaveBeenCalled();
  });

  it("rejects a poId that does not belong to the business", async () => {
    vi.mocked(dbMock.supplierBill.findFirst).mockResolvedValue(existingBill as never);
    vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue(null as never);

    await expect(
      updateSupplierBill("biz-1", "bill-1", { poId: "foreign-po" }),
    ).rejects.toThrow("Purchase order not found");
    expect(dbMock.supplierBill.update).not.toHaveBeenCalled();
  });

  it("rejects a jobId that does not belong to the business", async () => {
    vi.mocked(dbMock.supplierBill.findFirst).mockResolvedValue(existingBill as never);
    vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue(null as never);

    await expect(
      updateSupplierBill("biz-1", "bill-1", { jobId: "foreign-job" }),
    ).rejects.toThrow("Job not found");
    expect(dbMock.supplierBill.update).not.toHaveBeenCalled();
  });

  it("accepts FKs that belong to the business", async () => {
    vi.mocked(dbMock.supplierBill.findFirst).mockResolvedValue(existingBill as never);
    vi.mocked(dbMock.supplier.findFirst).mockResolvedValue({ id: "sup-own" } as never);
    vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({ id: "po-own" } as never);
    vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue({ id: "job-own" } as never);
    vi.mocked(dbMock.supplierBill.update).mockResolvedValue({
      ...existingBill,
      supplierId: "sup-own",
      poId: "po-own",
      jobId: "job-own",
      supplier: { name: "Own Supplier" },
    } as never);

    const result = await updateSupplierBill("biz-1", "bill-1", {
      supplierId: "sup-own",
      poId: "po-own",
      jobId: "job-own",
    });
    expect(result.supplierName).toBe("Own Supplier");
    expect(dbMock.supplierBill.update).toHaveBeenCalledOnce();
  });

  it("allows clearing supplierId with null without a lookup", async () => {
    vi.mocked(dbMock.supplierBill.findFirst).mockResolvedValue(existingBill as never);
    vi.mocked(dbMock.supplierBill.update).mockResolvedValue(existingBill as never);

    const result = await updateSupplierBill("biz-1", "bill-1", { supplierId: null });
    expect(result.id).toBe("bill-1");
    expect(dbMock.supplier.findFirst).not.toHaveBeenCalled();
    expect(dbMock.supplierBill.update).toHaveBeenCalledOnce();
  });
});

describe("createSupplierBill — FK tenant validation (M-03)", () => {
  const input = {
    billNumber: "BILL-002",
    dateIssued: "2026-09-01",
    subtotalPence: 10000,
    vatAmountPence: 2000,
    totalPence: 12000,
    lineItems: [{ description: "Materials", unitCostPence: 10000, totalPence: 12000 }],
  };

  it("rejects a foreign supplierId", async () => {
    vi.mocked(dbMock.supplier.findFirst).mockResolvedValue(null as never);

    await expect(createSupplierBill("biz-1", { ...input, supplierId: "foreign-supplier" })).rejects.toThrow(
      "Supplier not found",
    );
    expect(dbMock.supplierBill.create).not.toHaveBeenCalled();
  });

  it("rejects a foreign poId", async () => {
    vi.mocked(dbMock.supplier.findFirst).mockResolvedValue({ id: "sup-own" } as never);
    vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue(null as never);

    await expect(createSupplierBill("biz-1", { ...input, poId: "foreign-po" })).rejects.toThrow(
      "Purchase order not found",
    );
    expect(dbMock.supplierBill.create).not.toHaveBeenCalled();
  });

  it("rejects a foreign jobId", async () => {
    vi.mocked(dbMock.supplier.findFirst).mockResolvedValue({ id: "sup-own" } as never);
    vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({ id: "po-own" } as never);
    vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue(null as never);

    await expect(createSupplierBill("biz-1", { ...input, jobId: "foreign-job" })).rejects.toThrow(
      "Job not found",
    );
    expect(dbMock.supplierBill.create).not.toHaveBeenCalled();
  });
});
