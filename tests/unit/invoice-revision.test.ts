import { describe, expect, it, vi, beforeEach } from "vitest";

const { mockTx } = vi.hoisted(() => ({
  mockTx: {
    invoice: {
      findFirst: vi.fn(),
      update: vi.fn(),
      create: vi.fn(),
    },
    invoiceRevision: {
      create: vi.fn(),
    },
    invoiceLineItem: {
      createMany: vi.fn(),
      deleteMany: vi.fn(),
      findMany: vi.fn(),
    },
  },
}));

vi.mock("@/server/db", () => ({
  db: {
    $transaction: vi.fn((fn: (tx: typeof mockTx) => unknown) => fn(mockTx)),
    invoice: { findFirst: vi.fn() },
    invoiceRevision: { findMany: vi.fn() },
  },
}));

vi.mock("@/server/businesses", () => ({
  getBusinessWithSettings: vi.fn().mockResolvedValue({
    id: "biz-1",
    settings: {
      quoteNumberFormat: "QT-{SEQ:5}-{YYYY}",
      invoiceNumberFormat: "INV-{SEQ:5}-{YYYY}",
      vatRateBp: 2000,
      isVatRegistered: true,
      vatNumber: "GB123",
      currency: "GBP",
      defaultInvoicePaymentDays: 30,
      defaultInvoicePaymentTerms: "",
      statutoryInterestBaseRateBp: 500,
    },
  }),
}));

vi.mock("@/lib/env", () => ({
  env: { appUrl: "http://localhost:3000", authSecret: "test", aiApiKey: "", aiBaseUrl: "", aiModel: "", emailUser: "", emailPass: "" },
  assertEnvOk: () => undefined,
  isEmailConfigured: () => false,
  isAiConfigured: () => false,
}));

import { updateInvoice, listInvoiceRevisions } from "@/server/invoices";

const d = new Date("2026-01-01T00:00:00.000Z");

function makeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: "i1",
    businessId: "biz-1",
    clientId: null,
    sourceQuotationId: null,
    invoiceNumber: "INV-00001-2026",
    status: "SENT",
    title: "Test",
    description: "",
    currency: "GBP",
    clientIsBusiness: true,
    isVatRegistered: true,
    vatNumber: null,
    vatRateBp: 2000,
    isCisReverseCharge: false,
    cisVatWouldHaveBeenPence: null,
    statutoryInterestBaseRateBp: 500,
    paymentTerms: "",
    paymentDueDays: 30,
    issuedAt: d,
    dueAt: d,
    sentAt: d,
    paidAt: null,
    voidedAt: null,
    voidReason: null,
    netSubtotalPence: 100000n,
    vatAmountPence: 20000n,
    grandTotalPence: 120000n,
    isComputed: true,
    aiWarningsJson: null,
    revision: 1,
    createdById: "u1",
    updatedByUserId: null,
    createdAt: d,
    updatedAt: d,
    client: null,
    sourceQuotation: null,
    lineItems: [
      {
        id: "li1",
        invoiceId: "i1",
        description: "Labour",
        quantity: 1,
        unit: "",
        unitCostPence: 100000n,
        labourHours: null,
        labourRatePencePerHour: null,
        vatRateBp: 2000,
        sortOrder: 0,
        isManual: true,
        isAiSuggested: false,
        isConfirmed: true,
        subtotalPence: 100000n,
        totalPence: 100000n,
        createdAt: d,
        updatedAt: d,
      },
    ],
    payments: [],
    ...overrides,
  };
}

let row: ReturnType<typeof makeRow>;

beforeEach(() => {
  vi.clearAllMocks();
  row = makeRow();
  mockTx.invoice.findFirst.mockImplementation(() => row);
  mockTx.invoice.update.mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
    const clean: Record<string, unknown> = { ...data };
    const rev = clean.revision as { increment?: number } | undefined;
    if (rev && typeof rev === "object") {
      clean.revision = row.revision + (rev.increment ?? 0);
    }
    row = { ...row, ...clean };
    return row;
  });
  mockTx.invoiceRevision.create.mockResolvedValue({ id: "r1" });
  mockTx.invoiceLineItem.createMany.mockResolvedValue({ count: 1 });
  mockTx.invoiceLineItem.deleteMany.mockResolvedValue({ count: 1 });
});

const lineItems = [
  { description: "Labour", quantity: 1, unit: "", unitCostPence: 90_000, labourHours: null, labourRatePencePerHour: null, vatRateBp: 2000, isManual: true, isAiSuggested: false, isConfirmed: true },
];

describe("updateInvoice — revising sent invoices", () => {
  it("snapshots the previous state and bumps the revision when revising a SENT invoice", async () => {
    const result = await updateInvoice("biz-1", "i1", { title: "Reduced amount" }, "owner-1", lineItems, { revise: true });

    expect(mockTx.invoiceRevision.create).toHaveBeenCalledTimes(1);
    const snapshot = mockTx.invoiceRevision.create.mock.calls[0][0].data;
    expect(snapshot.invoiceId).toBe("i1");
    expect(snapshot.revisionNumber).toBe(1); // pre-change state under the old number
    expect(snapshot.createdById).toBe("owner-1");
    expect(JSON.parse(snapshot.dataJson).invoiceNumber).toBe("INV-00001-2026");
    expect(result.revision).toBe(2);
  });

  it("rejects editing a SENT invoice without the explicit revise flag", async () => {
    await expect(updateInvoice("biz-1", "i1", { title: "Oops" }, "owner-1", lineItems)).rejects.toMatchObject({ status: 409 });
    await expect(updateInvoice("biz-1", "i1", { title: "Oops" }, "owner-1", lineItems)).rejects.toThrow(/revise it explicitly/);
    expect(mockTx.invoiceRevision.create).not.toHaveBeenCalled();
  });

  it("rejects revising a VOID invoice", async () => {
    row = makeRow({ status: "VOID" });
    await expect(updateInvoice("biz-1", "i1", { title: "X" }, "owner-1", lineItems, { revise: true })).rejects.toMatchObject({ status: 409 });
  });

  it("rejects revising a PAID invoice — credit note is the correct path", async () => {
    row = makeRow({ status: "PAID" });
    await expect(updateInvoice("biz-1", "i1", { title: "X" }, "owner-1", lineItems, { revise: true })).rejects.toMatchObject({ status: 409 });
    await expect(updateInvoice("biz-1", "i1", { title: "X" }, "owner-1", lineItems, { revise: true })).rejects.toThrow(/credit note/);
  });

  it("leaves DRAFT edits alone — no snapshot, no revision bump", async () => {
    row = makeRow({ status: "DRAFT", revision: 1 });
    const result = await updateInvoice("biz-1", "i1", { title: "Draft edit" }, "owner-1", lineItems);
    expect(mockTx.invoiceRevision.create).not.toHaveBeenCalled();
    expect(result.revision).toBe(1);
  });

  it("flips a PARTIAL invoice to PAID when a revision drops the total to or below what is paid", async () => {
    row = makeRow({
      status: "PARTIAL",
      payments: [
        { id: "p1", invoiceId: "i1", amountPence: 150_000n, method: "bank", reference: null, notes: null, receivedAt: d, recordedById: "u1", createdAt: d },
      ],
    });
    // Recompute uses the passed line items: net £900 + VAT £180 = £1,080 grand,
    // well below the £1,500 already paid.
    const result = await updateInvoice("biz-1", "i1", { title: "Reduced" }, "owner-1", lineItems, { revise: true });
    expect(result.status).toBe("PAID");
    const paidCall = mockTx.invoice.update.mock.calls.find((c) => (c[0] as { data?: Record<string, unknown> }).data?.status === "PAID");
    expect(paidCall).toBeTruthy();
  });

  it("flips an OVERDUE invoice to PAID when a revision drops the total to or below what is paid", async () => {
    // PAY-08: the flip used to check PARTIAL only, so a covered OVERDUE
    // invoice stayed OVERDUE and kept chasing reminders for settled debt.
    row = makeRow({
      status: "OVERDUE",
      payments: [
        { id: "p1", invoiceId: "i1", amountPence: 150_000n, method: "bank", reference: null, notes: null, receivedAt: d, recordedById: "u1", createdAt: d },
      ],
    });
    const result = await updateInvoice("biz-1", "i1", { title: "Reduced" }, "owner-1", lineItems, { revise: true });
    expect(result.status).toBe("PAID");
    const paidCall = mockTx.invoice.update.mock.calls.find((c) => (c[0] as { data?: Record<string, unknown> }).data?.status === "PAID");
    expect(paidCall).toBeTruthy();
  });
});

describe("listInvoiceRevisions", () => {
  it("returns snapshots newest-first for the owner's business", async () => {
    const { db } = await import("@/server/db");
    (db.invoice.findFirst as ReturnType<typeof vi.fn>).mockResolvedValue({ id: "i1" });
    (db.invoiceRevision.findMany as ReturnType<typeof vi.fn>).mockResolvedValue([
      { revisionNumber: 2, createdAt: new Date("2026-01-02"), createdById: "u1" },
      { revisionNumber: 1, createdAt: new Date("2026-01-01"), createdById: "u1" },
    ]);
    const list = await listInvoiceRevisions("biz-1", "i1");
    expect(list.map((r) => r.revisionNumber)).toEqual([2, 1]);
    const where = (db.invoiceRevision.findMany as ReturnType<typeof vi.fn>).mock.calls[0][0].where;
    expect(where.invoice.businessId).toBe("biz-1");
  });
});
