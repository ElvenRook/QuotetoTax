import { describe, expect, it, vi, beforeEach } from "vitest";

const { mockDb, mockEnv } = vi.hoisted(() => {
  const mockDb = {
    businessSettings: {
      findUnique: vi.fn().mockResolvedValue(null),
    },
    business: {
      findUnique: vi.fn().mockResolvedValue({ ownerId: "owner-1" }),
      findFirst: vi.fn().mockResolvedValue({ id: "biz-1", paymentSeq: 0 }),
      update: vi.fn().mockResolvedValue({ id: "biz-1" }),
    },
    bankTransaction: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
      update: vi.fn().mockImplementation(({ where, data }) =>
        Promise.resolve({ id: where.id, ...data, amountPence: BigInt(0), createdAt: new Date() }),
      ),
    },
    bankImport: {
      update: vi.fn().mockResolvedValue({ id: "bi-1" }),
    },
    invoice: {
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
      update: vi.fn().mockResolvedValue({}),
    },
    invoicePayment: {
      create: vi.fn().mockImplementation(({ data }) =>
        Promise.resolve({ id: "pay-1", ...data, createdAt: new Date(), status: "COMPLETED" }),
      ),
      findMany: vi.fn().mockResolvedValue([]),
    },
    businessExpense: {
      findMany: vi.fn().mockResolvedValue([]),
    },
    $transaction: vi.fn().mockImplementation(async (fn: (tx: typeof mockDb) => Promise<unknown>) => {
      return fn(mockDb);
    }),
  };
  const mockEnv = { bankAutoMatchEnabled: true };
  return { mockDb, mockEnv };
});

vi.mock("@/server/db", () => ({ db: mockDb }));
vi.mock("@/lib/env", () => ({ env: mockEnv }));
vi.mock("@/lib/log", () => ({ log: vi.fn() }));
vi.mock("@/server/audit", () => ({ writeAudit: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@/server/invoices", () => ({
  computePaymentStatus: vi.fn().mockReturnValue({ status: "PAID", paidAt: new Date() }),
}));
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

import { autoMatchBusiness } from "@/server/bank-auto-match";

const ENABLED_AT = new Date("2026-10-01T00:00:00Z");

function openInvoice(over: Record<string, unknown> = {}) {
  return {
    id: "inv-1",
    invoiceNumber: "INV-00042",
    title: "Kitchen refit",
    grandTotalPence: BigInt(50_000),
    issuedAt: new Date("2026-09-01"),
    dueAt: new Date("2026-10-01"),
    billToName: null,
    client: null,
    payments: [],
    ...over,
  };
}

function creditRow(over: Record<string, unknown> = {}) {
  return {
    id: "bt-1",
    businessId: "biz-1",
    status: "UNMATCHED",
    amountPence: BigInt(50_000),
    date: new Date("2026-10-02"),
    reference: "INV-00042",
    description: "Payment from client",
    bankImportId: "bi-1",
    createdAt: new Date("2026-10-02T09:00:00Z"),
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mockEnv.bankAutoMatchEnabled = true;
  mockDb.businessSettings.findUnique.mockResolvedValue({
    bankAutoMatchEnabled: true,
    bankAutoMatchEnabledAt: ENABLED_AT,
  });
  mockDb.business.findUnique.mockResolvedValue({ ownerId: "owner-1" });
  mockDb.invoice.findMany.mockResolvedValue([openInvoice()]);
  mockDb.invoice.findFirst.mockResolvedValue(
    openInvoice({ type: "INVOICE", status: "SENT" }),
  );
  mockDb.bankTransaction.findFirst.mockImplementation(({ where }) =>
    Promise.resolve({ ...creditRow(), id: where.id }),
  );
  mockDb.bankTransaction.update.mockImplementation(({ where, data }) =>
    Promise.resolve({ ...creditRow(), ...data, id: where.id }),
  );
});

describe("autoMatchBusiness — gates", () => {
  it("returns gate=env when the global flag is off", async () => {
    mockEnv.bankAutoMatchEnabled = false;

    const result = await autoMatchBusiness("biz-1");

    expect(result).toEqual({ matched: 0, considered: 0, skipped: 0, gate: "env" });
    expect(mockDb.bankTransaction.findMany).not.toHaveBeenCalled();
  });

  it("returns gate=settings when the business toggle is off", async () => {
    mockDb.businessSettings.findUnique.mockResolvedValue({
      bankAutoMatchEnabled: false,
      bankAutoMatchEnabledAt: ENABLED_AT,
    });

    const result = await autoMatchBusiness("biz-1");

    expect(result.gate).toBe("settings");
    expect(mockDb.bankTransaction.findMany).not.toHaveBeenCalled();
  });

  it("returns gate=settings when enabled but never stamped (no enabledAt)", async () => {
    mockDb.businessSettings.findUnique.mockResolvedValue({
      bankAutoMatchEnabled: true,
      bankAutoMatchEnabledAt: null,
    });

    const result = await autoMatchBusiness("biz-1");

    expect(result.gate).toBe("settings");
    expect(mockDb.bankTransaction.findMany).not.toHaveBeenCalled();
  });

  it("queries only unmatched credits imported at/after the cut-off", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([]);

    const result = await autoMatchBusiness("biz-1");

    expect(result.matched).toBe(0);
    const args = mockDb.bankTransaction.findMany.mock.calls[0][0];
    expect(args.where.status).toBe("UNMATCHED");
    expect(args.where.amountPence).toEqual({ gt: 0n });
    expect(args.where.createdAt).toEqual({ gte: ENABLED_AT });
  });
});

describe("autoMatchBusiness — matching", () => {
  it("auto-matches a reference-unique exact settlement with matchedVia=AUTO_REF", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([creditRow()]);

    const result = await autoMatchBusiness("biz-1");

    expect(result.matched).toBe(1);
    expect(result.skipped).toBe(0);
    // matchTransactionToInvoice ran with the auto provenance
    expect(mockDb.invoicePayment.create).toHaveBeenCalled();
    const bankUpdates = mockDb.bankTransaction.update.mock.calls;
    const finalUpdate = bankUpdates[bankUpdates.length - 1][0];
    expect(finalUpdate.data.matchedVia).toBe("AUTO_REF");
    expect(finalUpdate.data.status).toBe("MATCHED");
  });

  it("skips a reference-unique underpayment (partial stays manual)", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([
      creditRow({ amountPence: BigInt(49_500) }),
    ]);

    const result = await autoMatchBusiness("biz-1");

    expect(result.matched).toBe(0);
    expect(result.skipped).toBe(1);
    expect(mockDb.invoicePayment.create).not.toHaveBeenCalled();
  });

  it("skips amount-only candidates with no reference evidence", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([
      creditRow({ reference: null, description: "RANDOM PAYMENT" }),
    ]);

    const result = await autoMatchBusiness("biz-1");

    expect(result.matched).toBe(0);
    expect(result.skipped).toBe(1);
    expect(mockDb.invoicePayment.create).not.toHaveBeenCalled();
  });

  it("skips debits entirely (candidates query never runs for them)", async () => {
    // findMany is scoped to amountPence > 0, so a debit never reaches the loop;
    // simulate an empty eligible set.
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([]);

    const result = await autoMatchBusiness("biz-1");

    expect(result.matched).toBe(0);
    expect(result.considered).toBe(0);
    expect(mockDb.businessExpense.findMany).not.toHaveBeenCalled();
  });

  it("does nothing when there are no open invoice candidates", async () => {
    mockDb.invoice.findMany.mockResolvedValue([]);
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([creditRow()]);

    const result = await autoMatchBusiness("biz-1");

    expect(result.matched).toBe(0);
    expect(result.skipped).toBe(1);
    expect(mockDb.invoicePayment.create).not.toHaveBeenCalled();
  });

  it("never requests a write-off on the auto path", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([creditRow()]);

    await autoMatchBusiness("biz-1");

    expect(mockDb.invoicePayment.create).toHaveBeenCalledTimes(1);
    expect(mockDb.invoicePayment.create.mock.calls[0][0].data.method).toBe("BACS");
  });

  it("survives a per-row failure (race) and continues", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([creditRow({ id: "bt-1" }), creditRow({ id: "bt-2" })]);
    mockDb.invoice.findFirst
      .mockResolvedValueOnce({
        id: "inv-1", businessId: "biz-1", type: "INVOICE", status: "PAID",
        grandTotalPence: BigInt(50_000), dueAt: new Date("2026-10-01"),
      })
      .mockResolvedValueOnce({
        id: "inv-1", businessId: "biz-1", type: "INVOICE", status: "SENT",
        grandTotalPence: BigInt(50_000), dueAt: new Date("2026-10-01"),
      });

    const result = await autoMatchBusiness("biz-1");

    expect(result.matched + result.skipped).toBe(2);
  });
});
