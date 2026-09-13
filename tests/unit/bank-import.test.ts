import { describe, expect, it, vi, beforeEach } from "vitest";

const { mockDb } = vi.hoisted(() => {
  const mockDb = {
    business: {
      findFirst: vi.fn().mockResolvedValue({ id: "biz-1", organizationId: "org-1", paymentSeq: 0 }),
      findUnique: vi.fn().mockResolvedValue({ id: "biz-1", organizationId: "org-1", paymentSeq: 0 }),
      update: vi.fn().mockResolvedValue({ id: "biz-1" }),
    },
    bankImport: {
      create: vi.fn().mockImplementation(({ data }) =>
        Promise.resolve({ id: "bi-1", ...data, createdAt: new Date() }),
      ),
      update: vi.fn().mockResolvedValue({ id: "bi-1" }),
      findMany: vi.fn().mockResolvedValue([]),
      findFirst: vi.fn().mockResolvedValue(null),
    },
    bankTransaction: {
      createMany: vi.fn().mockResolvedValue({ count: 0 }),
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockImplementation(({ where, data }) =>
        Promise.resolve({ id: where.id, ...data, amountPence: BigInt(0), createdAt: new Date() }),
      ),
      count: vi.fn().mockResolvedValue(0),
    },
    businessExpense: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
    },
    invoice: {
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn().mockResolvedValue({}),
    },
    invoicePayment: {
      create: vi.fn().mockImplementation(({ data }) =>
        Promise.resolve({ id: "pay-1", ...data, createdAt: new Date(), status: "COMPLETED" }),
      ),
      findFirst: vi.fn().mockResolvedValue(null),
      findMany: vi.fn().mockResolvedValue([]),
      delete: vi.fn().mockResolvedValue({}),
    },
    $transaction: vi.fn().mockImplementation(async (fn: (tx: typeof mockDb) => Promise<unknown>) => {
      return fn(mockDb);
    }),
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
vi.mock("@/server/invoices", () => ({
  computePaymentStatus: vi.fn().mockReturnValue({ status: "PAID", paidAt: new Date() }),
}));
vi.mock("@/lib/csv-bank", () => ({
  parseBankCsv: vi.fn().mockReturnValue({
    headers: ["Date", "Description", "Amount"],
    rows: [
      { date: "2026-01-15", description: "Payment from Client", amountPence: 50_000, reference: "REF-001", _rowIndex: 2 },
      { date: "2026-01-16", description: "Direct Debit", amountPence: -12_000, reference: "DD-001", _rowIndex: 3 },
    ],
    errors: [],
    hasDebitCreditColumns: false,
  }),
}));
vi.mock("@/lib/log", () => ({ log: vi.fn() }));
vi.mock("@/server/audit", () => ({ writeAudit: vi.fn().mockResolvedValue(undefined) }));

import {
  importCsv,
  matchTransactionToExpense,
  matchTransactionToInvoice,
  unmatchTransaction,
  suggestMatches,
  bulkMatchByAmount,
} from "@/server/bank-import";

beforeEach(() => {
  vi.clearAllMocks();
});

describe("importCsv", () => {
  it("creates BankImport + BankTransactions from CSV", async () => {
    const result = await importCsv("owner-1", "biz-1", "statement.csv", "Date,Description,Amount\n2026-01-15,Payment,500.00");

    expect(result.id).toBe("bi-1");
    expect(result.originalFilename).toBe("statement.csv");
    expect(mockDb.bankImport.create).toHaveBeenCalled();
    expect(mockDb.bankTransaction.createMany).toHaveBeenCalled();
  });

  it("throws on CSV parse errors with no rows", async () => {
    const { parseBankCsv } = await import("@/lib/csv-bank");
    vi.mocked(parseBankCsv).mockReturnValueOnce({
      headers: [],
      rows: [],
      errors: [{ row: 0, column: "_file", message: "File too large" }],
      hasDebitCreditColumns: false,
    });

    await expect(
      importCsv("owner-1", "biz-1", "bad.csv", "data"),
    ).rejects.toThrow("CSV parsing failed: File too large");
  });
});

describe("matchTransactionToExpense", () => {
  it("rejects already-matched transactions", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      status: "MATCHED",
      amountPence: BigInt(50_000),
      bankImportId: "bi-1",
    });

    await expect(
      matchTransactionToExpense("owner-1", "biz-1", "bt-1", "exp-1"),
    ).rejects.toThrow("Transaction is already matched");
  });

  it("returns 404 when transaction not found", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce(null);

    await expect(
      matchTransactionToExpense("owner-1", "biz-1", "bt-999", "exp-1"),
    ).rejects.toThrow("Bank transaction not found");
  });

  it("returns 404 when expense not found", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      status: "UNMATCHED",
    });
    mockDb.businessExpense.findFirst.mockResolvedValueOnce(null);

    await expect(
      matchTransactionToExpense("owner-1", "biz-1", "bt-1", "exp-999"),
    ).rejects.toThrow("Expense not found");
  });

  it("creates match and updates transaction", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      status: "UNMATCHED",
      bankImportId: "bi-1",
    });
    mockDb.businessExpense.findFirst.mockResolvedValueOnce({ id: "exp-1" });
    mockDb.bankTransaction.update.mockResolvedValueOnce({
      id: "bt-1",
      status: "MATCHED",
      matchedExpenseId: "exp-1",
      matchedAt: new Date(),
      amountPence: BigInt(50_000),
      createdAt: new Date(),
      bankImportId: "bi-1",
      date: new Date(),
      description: "test",
      reference: null,
      matchedInvoiceId: null,
    });

    const result = await matchTransactionToExpense("owner-1", "biz-1", "bt-1", "exp-1");

    expect(result.status).toBe("MATCHED");
    expect(result.matchedExpenseId).toBe("exp-1");
    expect(mockDb.bankImport.update).toHaveBeenCalled();
  });
});

describe("matchTransactionToInvoice", () => {
  it("rejects already-matched transactions", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      status: "MATCHED",
      amountPence: BigInt(50_000),
    });

    await expect(
      matchTransactionToInvoice("owner-1", "biz-1", "bt-1", "inv-1"),
    ).rejects.toThrow("Transaction is already matched");
  });

  it("rejects non-positive amounts", async () => {
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({
        id: "bt-1",
        businessId: "biz-1",
        status: "UNMATCHED",
        amountPence: BigInt(-10_000),
      });

    await expect(
      matchTransactionToInvoice("owner-1", "biz-1", "bt-1", "inv-1"),
    ).rejects.toThrow("Only incoming payments (credits) can be matched to invoices");
  });

  it("creates payment and recalculates invoice status", async () => {
    // First find: the outer check
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({
        id: "bt-1",
        businessId: "biz-1",
        status: "UNMATCHED",
        amountPence: BigInt(50_000),
        bankImportId: "bi-1",
        date: new Date("2026-01-15"),
        reference: "REF-001",
        description: "Client payment",
      });

    // Inside $transaction:
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      status: "UNMATCHED",
      amountPence: BigInt(50_000),
      bankImportId: "bi-1",
      date: new Date("2026-01-15"),
      reference: "REF-001",
      description: "Client payment",
    });
    mockDb.invoice.findFirst.mockResolvedValueOnce({
      id: "inv-1",
      businessId: "biz-1",
      type: "INVOICE",
      status: "SENT",
      grandTotalPence: BigInt(50_000),
      dueAt: new Date("2026-02-01"),
    });
    mockDb.business.findUnique.mockResolvedValue({ id: "biz-1", organizationId: "org-1", paymentSeq: 0 });
    mockDb.invoicePayment.findMany.mockResolvedValueOnce([
      { id: "pay-1", amountPence: BigInt(50_000), status: "COMPLETED" },
    ]);

    // Re-fetch after transaction
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      status: "MATCHED",
      matchedInvoiceId: "inv-1",
      matchedAt: new Date(),
      amountPence: BigInt(50_000),
      bankImportId: "bi-1",
      date: new Date("2026-01-15"),
      description: "Client payment",
      reference: "REF-001",
      matchedExpenseId: null,
      createdAt: new Date(),
    });

    const result = await matchTransactionToInvoice("owner-1", "biz-1", "bt-1", "inv-1");

    expect(result.status).toBe("MATCHED");
    expect(result.matchedInvoiceId).toBe("inv-1");
    expect(mockDb.invoicePayment.create).toHaveBeenCalled();
    expect(mockDb.invoice.update).toHaveBeenCalled();
  });
});

describe("unmatchTransaction", () => {
  it("rejects unmatched transactions", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      bankImportId: "bi-1",
      date: new Date("2026-01-15"),
      description: "Payment",
      amountPence: BigInt(50_000),
      reference: null,
      status: "UNMATCHED",
      matchedExpenseId: null,
      matchedInvoiceId: null,
      matchedAt: null,
      createdAt: new Date(),
    });

    await expect(
      unmatchTransaction("owner-1", "biz-1", "bt-1"),
    ).rejects.toThrow("Transaction is not matched");
  });

  it("returns 404 when transaction not found", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce(null);

    await expect(
      unmatchTransaction("owner-1", "biz-1", "bt-999"),
    ).rejects.toThrow("Bank transaction not found");
  });

  it("removes payment and resets status when matched to invoice", async () => {
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({
        id: "bt-1",
        businessId: "biz-1",
        status: "MATCHED",
        matchedInvoiceId: "inv-1",
        amountPence: BigInt(50_000),
        bankImportId: "bi-1",
        date: new Date("2026-01-15"),
      });

    // Inside $transaction
    mockDb.invoicePayment.findFirst
      .mockResolvedValueOnce({ id: "pay-1", invoiceId: "inv-1" });
    mockDb.invoice.findFirst
      .mockResolvedValueOnce({
        id: "inv-1",
        businessId: "biz-1",
        grandTotalPence: BigInt(50_000),
        dueAt: new Date("2026-02-01"),
      });
    mockDb.invoicePayment.findMany.mockResolvedValueOnce([]);

    // Re-fetch after transaction
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      status: "UNMATCHED",
      matchedExpenseId: null,
      matchedInvoiceId: null,
      matchedAt: null,
      amountPence: BigInt(50_000),
      bankImportId: "bi-1",
      date: new Date("2026-01-15"),
      description: "test",
      reference: null,
      createdAt: new Date(),
    });

    const result = await unmatchTransaction("owner-1", "biz-1", "bt-1");

    expect(result.status).toBe("UNMATCHED");
    expect(result.matchedInvoiceId).toBeNull();
    expect(mockDb.invoicePayment.delete).toHaveBeenCalled();
    expect(mockDb.invoice.update).toHaveBeenCalled();
  });
});

describe("suggestMatches", () => {
  it("returns 404 when transaction not found", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce(null);

    await expect(
      suggestMatches("owner-1", "biz-1", "bt-999"),
    ).rejects.toThrow("Bank transaction not found");
  });

  it("finds invoices within tolerance (5% or £1 min)", async () => {
    const amount = 50_000; // £500
    const tolerance = Math.max(amount * 0.05, 100); // £25

    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      amountPence: BigInt(amount),
    });

    mockDb.invoice.findMany.mockResolvedValueOnce([
      {
        id: "inv-1",
        invoiceNumber: "INV-00001-2026",
        title: "Plumbing work",
        grandTotalPence: BigInt(50_000),
        client: { name: "Acme Ltd" },
      },
    ]);
    mockDb.businessExpense.findMany.mockResolvedValueOnce([]);

    const result = await suggestMatches("owner-1", "biz-1", "bt-1");

    expect(result.invoices.length).toBe(1);
    expect(result.invoices[0].id).toBe("inv-1");
    expect(result.invoices[0].grandTotalPence).toBe(50_000);
    expect(result.invoices[0].clientName).toBe("Acme Ltd");

    // Verify tolerance range was used
    const call = mockDb.invoice.findMany.mock.calls[0][0];
    expect(call.where.grandTotalPence.gte).toBe(BigInt(amount - tolerance));
    expect(call.where.grandTotalPence.lte).toBe(BigInt(amount + tolerance));
  });

  it("uses £1 minimum tolerance for small amounts", async () => {
    const amount = 15; // £0.15
    const tolerance = Math.max(amount * 0.05, 100); // £1 (minimum)

    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      amountPence: BigInt(amount),
    });
    mockDb.invoice.findMany.mockResolvedValueOnce([]);
    mockDb.businessExpense.findMany.mockResolvedValueOnce([]);

    await suggestMatches("owner-1", "biz-1", "bt-1");

    const call = mockDb.invoice.findMany.mock.calls[0][0];
    expect(call.where.grandTotalPence.gte).toBe(BigInt(amount - tolerance));
    expect(call.where.grandTotalPence.lte).toBe(BigInt(amount + tolerance));
  });
});

describe("bulkMatchByAmount", () => {
  it("skips non-positive amounts", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([
      { id: "bt-1", amountPence: BigInt(-500), status: "UNMATCHED", businessId: "biz-1", bankImportId: "bi-1" },
    ]);

    const result = await bulkMatchByAmount("owner-1", "biz-1");

    expect(result.matched).toBe(0);
    expect(result.skipped).toBe(1);
    expect(mockDb.invoice.findFirst).not.toHaveBeenCalled();
  });

  it("matches transactions with exact invoice amount", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([
      { id: "bt-1", amountPence: BigInt(50_000), status: "UNMATCHED", businessId: "biz-1", bankImportId: "bi-1", date: new Date("2026-01-15"), reference: null, description: "Payment" },
    ]);
    // 1st call: bulkMatchByAmount finds exact invoice match
    mockDb.invoice.findFirst.mockResolvedValueOnce({
      id: "inv-1",
      businessId: "biz-1",
      type: "INVOICE",
      status: "SENT",
      grandTotalPence: BigInt(50_000),
      dueAt: new Date("2026-02-01"),
    });

    // matchTransactionToInvoice calls:
    // 1. bankTransaction.findFirst (outer check)
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({
        id: "bt-1", businessId: "biz-1", status: "UNMATCHED", amountPence: BigInt(50_000),
        bankImportId: "bi-1", date: new Date("2026-01-15"), reference: null, description: "Payment",
      });
    // 2. bankTransaction.findFirst (inside tx re-read)
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({
        id: "bt-1", status: "UNMATCHED", amountPence: BigInt(50_000),
        bankImportId: "bi-1", date: new Date("2026-01-15"), reference: null, description: "Payment",
      });
    // 3. invoice.findFirst (inside tx) — 2nd call
    mockDb.invoice.findFirst
      .mockResolvedValueOnce({
        id: "inv-1", businessId: "biz-1", type: "INVOICE", status: "SENT",
        grandTotalPence: BigInt(50_000), dueAt: new Date("2026-02-01"),
      });
    mockDb.business.findFirst.mockResolvedValue({ id: "biz-1", organizationId: "org-1", paymentSeq: 0 });
    mockDb.invoicePayment.findMany.mockResolvedValueOnce([
      { id: "pay-1", amountPence: BigInt(50_000), status: "COMPLETED" },
    ]);

    // Re-fetch after match
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1", businessId: "biz-1", status: "MATCHED", matchedInvoiceId: "inv-1",
      matchedAt: new Date(), amountPence: BigInt(50_000), bankImportId: "bi-1",
      date: new Date("2026-01-15"), description: "Payment", reference: null,
      matchedExpenseId: null, createdAt: new Date(),
    });

    const result = await bulkMatchByAmount("owner-1", "biz-1");

    expect(result.matched).toBe(1);
    expect(result.skipped).toBe(0);
  });

  it("skips when no exact invoice match found", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([
      { id: "bt-1", amountPence: BigInt(50_000), status: "UNMATCHED", businessId: "biz-1", bankImportId: "bi-1", date: new Date(), reference: null, description: "Payment" },
    ]);
    mockDb.invoice.findFirst.mockResolvedValueOnce(null);

    const result = await bulkMatchByAmount("owner-1", "biz-1");

    expect(result.matched).toBe(0);
    expect(result.skipped).toBe(1);
  });
});
