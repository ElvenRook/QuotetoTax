import { describe, expect, it, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => {
  const mockDb = {
    invoice: { findMany: vi.fn().mockResolvedValue([]) },
    supplierBill: { findMany: vi.fn().mockResolvedValue([]) },
    businessExpense: { findMany: vi.fn().mockResolvedValue([]) },
    business: { findUnique: vi.fn().mockResolvedValue({ id: "biz-1", organizationId: "org-1" }) },
    vatComputation: {
      create: vi.fn().mockImplementation(({ data }) =>
        Promise.resolve({
          id: "vc-1",
          ...data,
          totalSalesPence: data.totalSalesPence ?? BigInt(0),
          totalPurchasesPence: data.totalPurchasesPence ?? BigInt(0),
          vatDuePence: data.vatDuePence ?? BigInt(0),
          vatReclaimedPence: data.vatReclaimedPence ?? BigInt(0),
          netVatDuePence: data.netVatDuePence ?? BigInt(0),
          computedAt: new Date(),
        }),
      ),
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
    },
    vatTransaction: {
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
      findMany: vi.fn().mockResolvedValue([]),
    },
  };
  return { mockDb };
});

vi.mock("@/server/db", () => ({ db: mockDb }));
vi.mock("@/server/errors", () => ({
  ApiError: class extends Error {
    status: number;
    constructor(message: string, status = 400) {
      super(message);
      this.name = "ApiError";
      this.status = status;
    }
  },
}));
vi.mock("@/lib/env", () => ({
  env: { webhookSecret: "wh-secret", appUrl: "http://localhost:3000" },
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));

import { computeVat, exportVatCsv } from "@/server/vat";

beforeEach(() => {
  vi.clearAllMocks();
});

function makeInvoices(rows: Array<{ id: string; subtotalPence: number; vatRateBp: number }>) {
  return rows.map((r) => ({
    id: r.id,
    type: "INVOICE",
    status: "SENT",
    issuedAt: new Date("2026-01-15"),
    createdAt: new Date("2026-01-15"),
    lineItems: [
      { subtotalPence: BigInt(r.subtotalPence), vatRateBp: r.vatRateBp, isConfirmed: true },
    ],
  }));
}

function makeCreditNotes(rows: Array<{ id: string; subtotalPence: number; vatRateBp: number }>) {
  return rows.map((r) => ({
    id: r.id,
    type: "CREDIT_NOTE",
    status: "SENT",
    issuedAt: new Date("2026-02-10"),
    createdAt: new Date("2026-02-10"),
    lineItems: [
      { subtotalPence: BigInt(r.subtotalPence), vatRateBp: r.vatRateBp, isConfirmed: true },
    ],
  }));
}

describe("aggregateByVatRate (via computeVat)", () => {
  it("aggregates multiple invoices at different VAT rates", async () => {
    mockDb.invoice.findMany
      .mockResolvedValueOnce(makeInvoices([
        { id: "inv-1", subtotalPence: 100_000, vatRateBp: 2000 },
        { id: "inv-2", subtotalPence: 50_000, vatRateBp: 500 },
      ]))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(makeInvoices([
        { id: "inv-1", subtotalPence: 100_000, vatRateBp: 2000 },
        { id: "inv-2", subtotalPence: 50_000, vatRateBp: 500 },
      ]))
      .mockResolvedValueOnce([]);
    mockDb.supplierBill.findMany.mockResolvedValue([]);

    const result = await computeVat("owner-1", "biz-1", new Date("2026-01-01"), new Date("2026-03-31"));

    expect(result.vatDuePence).toBe(22_500);
    expect(result.vatReclaimedPence).toBe(0);
    expect(result.netVatDuePence).toBe(22_500);
    expect(result.totalSalesPence).toBe(150_000);
  });

  it("negates credit note amounts for PURCHASES", async () => {
    mockDb.invoice.findMany
      .mockResolvedValueOnce(makeInvoices([
        { id: "inv-1", subtotalPence: 20_000, vatRateBp: 2000 },
      ]))
      .mockResolvedValueOnce(makeCreditNotes([
        { id: "cn-1", subtotalPence: 10_000, vatRateBp: 2000 },
      ]))
      .mockResolvedValueOnce(makeInvoices([
        { id: "inv-1", subtotalPence: 20_000, vatRateBp: 2000 },
      ]))
      .mockResolvedValueOnce(makeCreditNotes([
        { id: "cn-1", subtotalPence: 10_000, vatRateBp: 2000 },
      ]));
    mockDb.supplierBill.findMany.mockResolvedValue([]);

    const result = await computeVat("owner-1", "biz-1", new Date("2026-01-01"), new Date("2026-03-31"));

    expect(result.vatDuePence).toBe(4_000);
    expect(result.vatReclaimedPence).toBe(2_000);
    expect(result.netVatDuePence).toBe(2_000);
  });

  it("computes VAT due = sales VAT, VAT reclaimed = abs(purchases VAT), net = due - reclaimed", async () => {
    mockDb.invoice.findMany
      .mockResolvedValueOnce(makeInvoices([
        { id: "inv-1", subtotalPence: 100_000, vatRateBp: 2000 },
        { id: "inv-2", subtotalPence: 20_000, vatRateBp: 500 },
      ]))
      .mockResolvedValueOnce(makeCreditNotes([
        { id: "cn-1", subtotalPence: 30_000, vatRateBp: 2000 },
      ]))
      .mockResolvedValueOnce(makeInvoices([
        { id: "inv-1", subtotalPence: 100_000, vatRateBp: 2000 },
        { id: "inv-2", subtotalPence: 20_000, vatRateBp: 500 },
      ]))
      .mockResolvedValueOnce(makeCreditNotes([
        { id: "cn-1", subtotalPence: 30_000, vatRateBp: 2000 },
      ]));
    mockDb.supplierBill.findMany.mockResolvedValue([]);

    const result = await computeVat("owner-1", "biz-1", new Date("2026-01-01"), new Date("2026-03-31"));

    expect(result.vatDuePence).toBe(21_000);
    expect(result.vatReclaimedPence).toBe(6_000);
    expect(result.netVatDuePence).toBe(15_000);
  });

  it("returns zero VAT when no invoices in period", async () => {
    mockDb.invoice.findMany.mockResolvedValue([]);
    mockDb.supplierBill.findMany.mockResolvedValue([]);

    const result = await computeVat("owner-1", "biz-1", new Date("2026-01-01"), new Date("2026-03-31"));

    expect(result.vatDuePence).toBe(0);
    expect(result.vatReclaimedPence).toBe(0);
    expect(result.netVatDuePence).toBe(0);
    expect(result.totalSalesPence).toBe(0);
  });

  it("handles single rate correctly", async () => {
    mockDb.invoice.findMany
      .mockResolvedValueOnce(makeInvoices([
        { id: "inv-1", subtotalPence: 50_000, vatRateBp: 2000 },
        { id: "inv-2", subtotalPence: 30_000, vatRateBp: 2000 },
      ]))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce(makeInvoices([
        { id: "inv-1", subtotalPence: 50_000, vatRateBp: 2000 },
        { id: "inv-2", subtotalPence: 30_000, vatRateBp: 2000 },
      ]))
      .mockResolvedValueOnce([]);
    mockDb.supplierBill.findMany.mockResolvedValue([]);

    const result = await computeVat("owner-1", "biz-1", new Date("2026-01-01"), new Date("2026-03-31"));

    expect(result.vatDuePence).toBe(16_000);
    expect(result.totalSalesPence).toBe(80_000);
  });

  it("throws when period start >= period end", async () => {
    await expect(
      computeVat("owner-1", "biz-1", new Date("2026-03-01"), new Date("2026-01-01")),
    ).rejects.toThrow("Period start must be before period end");

    await expect(
      computeVat("owner-1", "biz-1", new Date("2026-01-01"), new Date("2026-01-01")),
    ).rejects.toThrow("Period start must be before period end");
  });
});

describe("exportVatCsv", () => {
  it("returns CSV header only when no computations exist", async () => {
    mockDb.vatComputation.findMany.mockResolvedValue([]);

    const csv = await exportVatCsv("owner-1", "biz-1", new Date("2026-01-01"), new Date("2026-03-31"));

    expect(csv).toBe("Date,Type,Reference,Net (£),VAT (£),VAT Rate (%)\n");
  });

  it("returns correct CSV with header and data rows", async () => {
    mockDb.vatComputation.findMany.mockResolvedValue([{ id: "vc-1" }]);
    mockDb.vatTransaction.findMany.mockResolvedValue([
      {
        date: new Date("2026-01-15"),
        type: "SALES",
        invoice: { invoiceNumber: "INV-00001-2026" },
        supplierBill: null,
        amountPence: BigInt(100_000),
        vatAmountPence: BigInt(20_000),
        vatRateBp: 2000,
      },
      {
        date: new Date("2026-02-10"),
        type: "PURCHASES",
        invoice: { invoiceNumber: "CN-00001-2026" },
        supplierBill: null,
        amountPence: BigInt(50_000),
        vatAmountPence: BigInt(10_000),
        vatRateBp: 2000,
      },
    ]);

    const csv = await exportVatCsv("owner-1", "biz-1", new Date("2026-01-01"), new Date("2026-03-31"));
    const lines = csv.split("\n");

    expect(lines[0]).toBe("Date,Type,Reference,Net (£),VAT (£),VAT Rate (%)");
    expect(lines[1]).toBe("2026-01-15,SALES,INV-00001-2026,1000.00,200.00,20.0");
    expect(lines[2]).toBe("2026-02-10,PURCHASES,CN-00001-2026,500.00,100.00,20.0");
    expect(lines.length).toBe(3);
  });
});
