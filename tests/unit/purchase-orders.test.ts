import { describe, it, expect, vi, beforeEach } from "vitest";

const dbMock = vi.hoisted(() => ({
  purchaseOrder: {
    create: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  purchaseOrderLineItem: {
    create: vi.fn(),
    deleteMany: vi.fn(),
  },
  purchaseOrderActivity: {
    create: vi.fn(),
    findMany: vi.fn(),
    deleteMany: vi.fn(),
  },
  business: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
  },
  businessSettings: {
    findFirst: vi.fn(),
    findUnique: vi.fn(),
  },
  jobCosting: {
    findFirst: vi.fn(),
  },
  jobCostEntry: {
    findFirst: vi.fn(),
    create: vi.fn(),
  },
  invoice: {
    findFirst: vi.fn(),
  },
  quotation: {
    findFirst: vi.fn(),
  },
}));

vi.mock("@/server/db", () => ({ db: dbMock }));

import {
  createPurchaseOrder,
  updatePurchaseOrder,
  transitionPoStatus,
  deletePurchaseOrder,
  matchInvoice,
  unmatchInvoice,
  copyQuotationToPo,
} from "@/server/purchase-orders";

beforeEach(() => {
  vi.clearAllMocks();
});

const mockPoRow = {
  id: "po-1",
  businessId: "biz-1",
  poNumber: "PO-00001-2026",
  status: "DRAFT",
  supplierId: null,
  supplier: null,
  jobId: null,
  quotationId: null,
  invoiceId: null,
  invoice: null,
  deliveryAddress: null,
  requiredDate: null,
  expectedDate: null,
  subtotalPence: 10000n,
  vatBp: 2000,
  totalPence: 12000n,
  notes: null,
  approvedAt: null,
  sentAt: null,
  receivedAt: null,
  billedAt: null,
  cancelledAt: null,
  createdAt: new Date(),
  updatedAt: new Date(),
  lineItems: [],
};

describe("purchase-orders server functions", () => {
  describe("createPurchaseOrder", () => {
    it("creates a PO with generated number", async () => {
      vi.mocked(dbMock.business.findUnique).mockResolvedValue({ id: "biz-1", poSeq: 0 } as never);
      vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue(null as never);
      vi.mocked(dbMock.business.update).mockResolvedValue({ id: "biz-1" } as never);
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue(null as never);
      vi.mocked(dbMock.purchaseOrder.create).mockResolvedValue(mockPoRow as never);

      const result = await createPurchaseOrder("biz-1", "user-1", "Admin", {
        lineItems: [
          { description: "Bricks", quantity: 100, unitCostPence: 50 },
        ],
      });

      expect(result.poNumber).toBe("PO-00001-2026");
      expect(result.status).toBe("DRAFT");
      expect(dbMock.purchaseOrder.create).toHaveBeenCalledOnce();
    });
  });

  describe("updatePurchaseOrder — FK tenant validation (R-08)", () => {
    it("rejects a jobId that does not belong to the business", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({ ...mockPoRow, status: "DRAFT" } as never);
      vi.mocked(dbMock.jobCosting.findFirst).mockResolvedValue(null as never);

      await expect(
        updatePurchaseOrder("biz-1", "po-1", "user-1", "Admin", { jobId: "foreign-job" }),
      ).rejects.toThrow("Job not found");
      expect(dbMock.purchaseOrder.update).not.toHaveBeenCalled();
    });

    it("rejects a quotationId that does not belong to the business", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({ ...mockPoRow, status: "DRAFT" } as never);
      vi.mocked(dbMock.quotation.findFirst).mockResolvedValue(null as never);

      await expect(
        updatePurchaseOrder("biz-1", "po-1", "user-1", "Admin", { quotationId: "foreign-quote" }),
      ).rejects.toThrow("Quotation not found");
      expect(dbMock.purchaseOrder.update).not.toHaveBeenCalled();
    });

    it("allows clearing jobId with null without a lookup", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({ ...mockPoRow, status: "DRAFT" } as never);
      vi.mocked(dbMock.purchaseOrder.update).mockResolvedValue({ ...mockPoRow, jobId: null } as never);

      const result = await updatePurchaseOrder("biz-1", "po-1", "user-1", "Admin", { jobId: null });
      expect(result.id).toBe("po-1");
      expect(dbMock.jobCosting.findFirst).not.toHaveBeenCalled();
      expect(dbMock.purchaseOrder.update).toHaveBeenCalledOnce();
    });
  });

  describe("transitionPoStatus", () => {
    it("transitions DRAFT → APPROVED", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({ ...mockPoRow, status: "DRAFT" } as never);
      vi.mocked(dbMock.purchaseOrder.update).mockResolvedValue({ ...mockPoRow, status: "APPROVED" } as never);

      const result = await transitionPoStatus("biz-1", "po-1", "APPROVED", "user-1", "Admin");

      expect(result.status).toBe("APPROVED");
      expect(dbMock.purchaseOrder.update).toHaveBeenCalledOnce();
    });

    it("rejects invalid transition DRAFT → RECEIVED", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({ ...mockPoRow, status: "DRAFT" } as never);

      await expect(
        transitionPoStatus("biz-1", "po-1", "RECEIVED", "user-1", "Admin"),
      ).rejects.toThrow("Cannot transition from DRAFT to RECEIVED");
    });

    it("creates job cost entry on RECEIVED (idempotent)", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({
        ...mockPoRow,
        status: "SENT",
        jobId: "job-1",
      } as never);
      vi.mocked(dbMock.purchaseOrder.update).mockResolvedValue({
        ...mockPoRow,
        status: "RECEIVED",
        jobId: "job-1",
      } as never);
      vi.mocked(dbMock.jobCostEntry.findFirst).mockResolvedValue(null as never);
      vi.mocked(dbMock.jobCostEntry.create).mockResolvedValue({} as never);

      await transitionPoStatus("biz-1", "po-1", "RECEIVED", "user-1", "Admin");

      expect(dbMock.jobCostEntry.create).toHaveBeenCalledOnce();
    });

    it("skips cost entry if already exists (idempotent)", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({
        ...mockPoRow,
        status: "SENT",
        jobId: "job-1",
      } as never);
      vi.mocked(dbMock.purchaseOrder.update).mockResolvedValue({
        ...mockPoRow,
        status: "RECEIVED",
        jobId: "job-1",
      } as never);
      vi.mocked(dbMock.jobCostEntry.findFirst).mockResolvedValue({ id: "existing" } as never);

      await transitionPoStatus("biz-1", "po-1", "RECEIVED", "user-1", "Admin");

      expect(dbMock.jobCostEntry.create).not.toHaveBeenCalled();
    });
  });

  describe("matchInvoice", () => {
    it("links an invoice to a RECEIVED PO", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst)
        .mockResolvedValueOnce({ ...mockPoRow, status: "RECEIVED" } as never);
      vi.mocked(dbMock.invoice.findFirst)
        .mockResolvedValueOnce({ id: "inv-1", invoiceNumber: "INV-001", grandTotalPence: 50000n, status: "DRAFT" } as never);
      vi.mocked(dbMock.purchaseOrder.update).mockResolvedValue({
        ...mockPoRow,
        status: "BILLED",
        invoiceId: "inv-1",
      } as never);

      const result = await matchInvoice("biz-1", "po-1", "inv-1", "user-1", "Admin");

      expect(result.invoiceId).toBe("inv-1");
      expect(result.status).toBe("BILLED");
    });

    it("rejects linking to a PO already linked", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({
        ...mockPoRow,
        status: "RECEIVED",
        invoiceId: "existing-inv",
      } as never);

      await expect(
        matchInvoice("biz-1", "po-1", "inv-1", "user-1", "Admin"),
      ).rejects.toThrow("already linked");
    });

    it("rejects linking VOID invoice", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst)
        .mockResolvedValueOnce({ ...mockPoRow, status: "RECEIVED" } as never);
      vi.mocked(dbMock.invoice.findFirst)
        .mockResolvedValueOnce({ id: "inv-1", status: "VOID" } as never);

      await expect(
        matchInvoice("biz-1", "po-1", "inv-1", "user-1", "Admin"),
      ).rejects.toThrow("Cannot link a VOID invoice");
    });

    it("rejects linking to non-RECEIVED/BILLED PO", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({
        ...mockPoRow,
        status: "SENT",
      } as never);

      await expect(
        matchInvoice("biz-1", "po-1", "inv-1", "user-1", "Admin"),
      ).rejects.toThrow("Can only link invoices");
    });
  });

  describe("unmatchInvoice", () => {
    it("unlinks invoice and reverts to RECEIVED", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({
        ...mockPoRow,
        status: "BILLED",
        invoiceId: "inv-1",
        invoice: { invoiceNumber: "INV-001" },
      } as never);
      vi.mocked(dbMock.purchaseOrder.update).mockResolvedValue({
        ...mockPoRow,
        status: "RECEIVED",
        invoiceId: null,
      } as never);

      const result = await unmatchInvoice("biz-1", "po-1", "user-1", "Admin");

      expect(result.invoiceId).toBeNull();
      expect(result.status).toBe("RECEIVED");
    });

    it("rejects unlinking when no invoice linked", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({
        ...mockPoRow,
        status: "RECEIVED",
        invoiceId: null,
        invoice: null,
      } as never);

      await expect(
        unmatchInvoice("biz-1", "po-1", "user-1", "Admin"),
      ).rejects.toThrow("not linked to an invoice");
    });
  });

  describe("deletePurchaseOrder", () => {
    it("deletes a DRAFT PO", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({
        ...mockPoRow,
        status: "DRAFT",
      } as never);
      vi.mocked(dbMock.purchaseOrderLineItem.deleteMany).mockResolvedValue({ count: 0 });
      vi.mocked(dbMock.purchaseOrderActivity.deleteMany).mockResolvedValue({ count: 0 });
      vi.mocked(dbMock.purchaseOrder.delete).mockResolvedValue(mockPoRow as never);

      await deletePurchaseOrder("biz-1", "po-1", "user-1", "Admin");

      expect(dbMock.purchaseOrder.delete).toHaveBeenCalledOnce();
    });

    it("rejects deleting a SENT PO", async () => {
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue({
        ...mockPoRow,
        status: "SENT",
      } as never);

      await expect(
        deletePurchaseOrder("biz-1", "po-1", "user-1", "Admin"),
      ).rejects.toThrow("Can only delete");
    });
  });

  describe("copyQuotationToPo", () => {
    it("copies quotation line items to a new PO", async () => {
      vi.mocked(dbMock.quotation.findFirst).mockResolvedValue({
        id: "q-1",
        quoteNumber: "QT-00001",
        lineItems: [
          { description: "Bricks", quantity: 100, unit: "units", unitCostPence: 50n, category: "MATERIAL", totalPence: 5000n },
        ],
      } as never);
      vi.mocked(dbMock.business.findUnique).mockResolvedValue({ id: "biz-1", poSeq: 0 } as never);
      vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue(null as never);
      vi.mocked(dbMock.business.update).mockResolvedValue({ id: "biz-1" } as never);
      vi.mocked(dbMock.purchaseOrder.findFirst).mockResolvedValue(null as never);
      vi.mocked(dbMock.purchaseOrder.create).mockResolvedValue(mockPoRow as never);

      const result = await copyQuotationToPo("biz-1", "user-1", "Admin", "q-1");

      expect(result.poNumber).toBeDefined();
    });

    it("rejects non-existent quotation", async () => {
      vi.mocked(dbMock.quotation.findFirst).mockResolvedValue(null as never);

      await expect(
        copyQuotationToPo("biz-1", "user-1", "Admin", "q-missing"),
      ).rejects.toThrow("Quotation not found");
    });
  });
});
