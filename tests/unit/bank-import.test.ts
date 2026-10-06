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
    accountCredit: {
      create: vi.fn().mockImplementation(({ data }) =>
        Promise.resolve({ id: "ac-1", appliedPence: BigInt(0), createdAt: new Date(), ...data }),
      ),
      findFirst: vi.fn().mockResolvedValue(null),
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
      { date: "2026-01-15", description: "Payment from Client", amountPence: 50_000, reference: "REF-001", balancePence: 100_000, _rowIndex: 2 },
      { date: "2026-01-16", description: "Direct Debit", amountPence: -12_000, reference: "DD-001", balancePence: 88_000, _rowIndex: 3 },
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
  bulkAcceptGreen,
  ignoreTransaction,
  restoreTransaction,
  parkOnAccount,
  getImport,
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

  it("skips rows already imported from a previous statement", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([
      {
        date: new Date("2026-01-15T00:00:00"),
        amountPence: BigInt(50_000),
        description: "Payment from Client",
        reference: "REF-001",
      },
    ]);

    const result = await importCsv("owner-1", "biz-1", "statement.csv", "ignored");

    expect(result.duplicateCount).toBe(1);
    expect(result.transactionCount).toBe(1);
    const createManyArgs = mockDb.bankTransaction.createMany.mock.calls[0][0];
    expect(createManyArgs.data).toHaveLength(1);
    expect(createManyArgs.data[0].description).toBe("Direct Debit");
  });

  it("rejects a fully duplicated statement with 409", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([
      { date: new Date("2026-01-15T00:00:00"), amountPence: BigInt(50_000), description: "Payment from Client", reference: "REF-001" },
      { date: new Date("2026-01-16T00:00:00"), amountPence: BigInt(-12_000), description: "Direct Debit", reference: "DD-001" },
    ]);

    await expect(
      importCsv("owner-1", "biz-1", "statement.csv", "ignored"),
    ).rejects.toThrow("Duplicate statement");
    expect(mockDb.bankImport.create).not.toHaveBeenCalled();
    expect(mockDb.bankTransaction.createMany).not.toHaveBeenCalled();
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
    // 1st: overpayment guard (nothing paid yet), 2nd: status recalculation
    mockDb.invoicePayment.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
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

  it("creates a WRITE_OFF payment for a ≤£1 remainder when requested", async () => {
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({
        id: "bt-1", businessId: "biz-1", status: "UNMATCHED", amountPence: BigInt(50_000),
        bankImportId: "bi-1", date: new Date("2026-01-15"), reference: null, description: "Payment",
      })
      .mockResolvedValueOnce({
        id: "bt-1", businessId: "biz-1", status: "UNMATCHED", amountPence: BigInt(50_000),
        bankImportId: "bi-1", date: new Date("2026-01-15"), reference: null, description: "Payment",
      })
      .mockResolvedValueOnce({
        id: "bt-1", businessId: "biz-1", status: "MATCHED", matchedInvoiceId: "inv-1",
        matchedAt: new Date(), amountPence: BigInt(50_000), bankImportId: "bi-1",
        date: new Date("2026-01-15"), reference: null, description: "Payment",
        matchedExpenseId: null, createdAt: new Date(),
      });
    mockDb.invoice.findFirst.mockResolvedValueOnce({
      id: "inv-1", businessId: "biz-1", type: "INVOICE", status: "SENT",
      grandTotalPence: BigInt(50_050), dueAt: new Date("2026-02-01"),
    });
    mockDb.invoicePayment.findMany.mockResolvedValueOnce([]); // guard

    const result = await matchTransactionToInvoice("owner-1", "biz-1", "bt-1", "inv-1", {
      writeOffRemainder: true,
    });

    expect(result.status).toBe("MATCHED");
    expect(mockDb.invoicePayment.create).toHaveBeenCalledTimes(2);

    const mainPayment = mockDb.invoicePayment.create.mock.calls[0][0].data;
    expect(mainPayment.amountPence).toBe(BigInt(50_000));
    expect(mainPayment.method).toBe("BACS");

    const writeOff = mockDb.invoicePayment.create.mock.calls[1][0].data;
    expect(writeOff.amountPence).toBe(BigInt(50));
    expect(writeOff.method).toBe("WRITE_OFF");
    expect(writeOff.bankTransactionId).toBeUndefined();
  });

  it("rejects a write-off above the £1 tolerance", async () => {
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({
        id: "bt-1", businessId: "biz-1", status: "UNMATCHED", amountPence: BigInt(50_000),
        bankImportId: "bi-1", date: new Date("2026-01-15"), reference: null, description: "Payment",
      })
      .mockResolvedValueOnce({
        id: "bt-1", businessId: "biz-1", status: "UNMATCHED", amountPence: BigInt(50_000),
        bankImportId: "bi-1", date: new Date("2026-01-15"), reference: null, description: "Payment",
      });
    mockDb.invoice.findFirst.mockResolvedValueOnce({
      id: "inv-1", businessId: "biz-1", type: "INVOICE", status: "SENT",
      grandTotalPence: BigInt(50_500), dueAt: new Date("2026-02-01"),
    });
    mockDb.invoicePayment.findMany.mockResolvedValueOnce([]); // guard

    await expect(
      matchTransactionToInvoice("owner-1", "biz-1", "bt-1", "inv-1", { writeOffRemainder: true }),
    ).rejects.toThrow("exceeds the £1.00 write-off tolerance");
  });

  it("creates a single payment when write-off is not requested", async () => {
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({
        id: "bt-1", businessId: "biz-1", status: "UNMATCHED", amountPence: BigInt(50_000),
        bankImportId: "bi-1", date: new Date("2026-01-15"), reference: null, description: "Payment",
      })
      .mockResolvedValueOnce({
        id: "bt-1", businessId: "biz-1", status: "UNMATCHED", amountPence: BigInt(50_000),
        bankImportId: "bi-1", date: new Date("2026-01-15"), reference: null, description: "Payment",
      })
      .mockResolvedValueOnce({
        id: "bt-1", businessId: "biz-1", status: "MATCHED", matchedInvoiceId: "inv-1",
        matchedAt: new Date(), amountPence: BigInt(50_000), bankImportId: "bi-1",
        date: new Date("2026-01-15"), reference: null, description: "Payment",
        matchedExpenseId: null, createdAt: new Date(),
      });
    mockDb.invoice.findFirst.mockResolvedValueOnce({
      id: "inv-1", businessId: "biz-1", type: "INVOICE", status: "SENT",
      grandTotalPence: BigInt(50_050), dueAt: new Date("2026-02-01"),
    });
    mockDb.invoicePayment.findMany.mockResolvedValueOnce([]); // guard

    const result = await matchTransactionToInvoice("owner-1", "biz-1", "bt-1", "inv-1");

    expect(result.status).toBe("MATCHED");
    expect(mockDb.invoicePayment.create).toHaveBeenCalledTimes(1);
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

  it("ranks a unique exact-amount invoice as GREEN with reasons", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      status: "UNMATCHED",
      bankImportId: "bi-1",
      amountPence: BigInt(50_000),
      date: new Date("2026-01-15"),
      reference: null,
      description: "Payment from Acme",
    });

    mockDb.invoice.findMany.mockResolvedValueOnce([
      {
        id: "inv-1",
        invoiceNumber: "INV-00001-2026",
        title: "Plumbing work",
        grandTotalPence: BigInt(50_000),
        issuedAt: new Date("2026-01-10"),
        dueAt: new Date("2026-02-01"),
        billToName: null,
        client: { name: "Acme Ltd" },
        payments: [],
      },
    ]);

    const result = await suggestMatches("owner-1", "biz-1", "bt-1");

    expect(result.invoices).toHaveLength(1);
    expect(result.expenses).toEqual([]);
    const inv = result.invoices[0];
    expect(inv.id).toBe("inv-1");
    expect(inv.outstandingPence).toBe(50_000);
    expect(inv.clientName).toBe("Acme Ltd");
    expect(inv.confidence).toBe("GREEN");
    expect(inv.reasons.some((r) => r.code === "AMOUNT_EXACT")).toBe(true);
    expect(inv.reasons.some((r) => r.code === "DATE_WINDOW")).toBe(true);

    // Candidates are loaded open-status-only; the amount window is applied
    // by the scoring engine, not by a server-side filter.
    const call = mockDb.invoice.findMany.mock.calls[0][0];
    expect(call.where.status.in).toEqual(["SENT", "PARTIAL", "OVERDUE"]);
    expect(call.where.grandTotalPence).toBeUndefined();
    expect(mockDb.businessExpense.findMany).not.toHaveBeenCalled();
  });

  it("scores debits against expenses and never queries invoices", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      status: "UNMATCHED",
      bankImportId: "bi-1",
      amountPence: BigInt(-12_000),
      date: new Date("2026-01-15"),
      reference: null,
      description: "B&Q TOOLS STORE 1234",
    });

    mockDb.businessExpense.findMany.mockResolvedValueOnce([
      {
        id: "exp-1",
        description: "B&Q tools",
        amountPence: BigInt(12_000),
        date: new Date("2026-01-14"),
      },
    ]);

    const result = await suggestMatches("owner-1", "biz-1", "bt-1");

    expect(result.invoices).toEqual([]);
    expect(result.expenses).toHaveLength(1);
    const exp = result.expenses[0];
    expect(exp.id).toBe("exp-1");
    expect(exp.confidence).toBe("GREEN");
    expect(exp.reasons.some((r) => r.code === "AMOUNT_EXACT")).toBe(true);
    expect(exp.reasons.some((r) => r.code === "DESC_OVERLAP")).toBe(true);
    expect(mockDb.invoice.findMany).not.toHaveBeenCalled();

    // ±5% window with a £1 minimum floor
    const call = mockDb.businessExpense.findMany.mock.calls[0][0];
    expect(call.where.amountPence.gte).toBe(BigInt(11_400));
    expect(call.where.amountPence.lte).toBe(BigInt(12_600));
  });

  it("uses £1 minimum tolerance for small amounts", async () => {
    const amount = 15; // £0.15
    const tolerance = Math.max(amount * 0.05, 100); // £1 (minimum)

    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      status: "UNMATCHED",
      bankImportId: "bi-1",
      amountPence: BigInt(-amount),
      date: new Date("2026-01-15"),
      reference: null,
      description: "Coffee",
    });
    mockDb.businessExpense.findMany.mockResolvedValueOnce([]);

    const result = await suggestMatches("owner-1", "biz-1", "bt-1");

    expect(result.expenses).toEqual([]);
    const call = mockDb.businessExpense.findMany.mock.calls[0][0];
    expect(call.where.amountPence.gte).toBe(BigInt(Math.max(amount - tolerance, 0)));
    expect(call.where.amountPence.lte).toBe(BigInt(amount + tolerance));
  });

  it("returns an empty result for zero-amount transactions", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({
      id: "bt-1",
      businessId: "biz-1",
      status: "UNMATCHED",
      bankImportId: "bi-1",
      amountPence: BigInt(0),
      date: new Date("2026-01-15"),
      reference: null,
      description: "",
    });

    const result = await suggestMatches("owner-1", "biz-1", "bt-1");

    expect(result).toEqual({ invoices: [], expenses: [] });
    expect(mockDb.invoice.findMany).not.toHaveBeenCalled();
    expect(mockDb.businessExpense.findMany).not.toHaveBeenCalled();
  });
});

describe("bulkAcceptGreen", () => {
  const creditTx = {
    id: "bt-1",
    businessId: "biz-1",
    status: "UNMATCHED",
    bankImportId: "bi-1",
    amountPence: BigInt(50_000),
    date: new Date("2026-01-15"),
    reference: null,
    description: "Payment",
  };

  it("skips debits with no matching expenses", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([
      { ...creditTx, id: "bt-9", amountPence: BigInt(-500), description: "Direct Debit" },
    ]);
    mockDb.invoice.findMany.mockResolvedValueOnce([]);
    mockDb.businessExpense.findMany.mockResolvedValueOnce([]);

    const result = await bulkAcceptGreen("owner-1", "biz-1");

    expect(result).toEqual({ matched: 0, suggested: 0, skipped: 1 });
    expect(mockDb.invoice.findMany).toHaveBeenCalledTimes(1);
    expect(mockDb.businessExpense.findMany).toHaveBeenCalledTimes(1);
    expect(mockDb.invoicePayment.create).not.toHaveBeenCalled();
  });

  it("accepts a GREEN credit end-to-end", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([creditTx]);
    mockDb.invoice.findMany.mockResolvedValueOnce([
      {
        id: "inv-1",
        invoiceNumber: "INV-00001-2026",
        title: "Plumbing work",
        grandTotalPence: BigInt(50_000),
        issuedAt: new Date("2026-01-10"),
        dueAt: new Date("2026-02-01"),
        billToName: null,
        client: null,
        payments: [],
      },
    ]);

    // matchTransactionToInvoice: outer check → in-tx re-read → re-fetch
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({ ...creditTx })
      .mockResolvedValueOnce({ ...creditTx })
      .mockResolvedValueOnce({
        ...creditTx,
        status: "MATCHED",
        matchedInvoiceId: "inv-1",
        matchedAt: new Date(),
        matchedExpenseId: null,
        createdAt: new Date(),
      });
    mockDb.invoice.findFirst.mockResolvedValueOnce({
      id: "inv-1",
      businessId: "biz-1",
      type: "INVOICE",
      status: "SENT",
      grandTotalPence: BigInt(50_000),
      dueAt: new Date("2026-02-01"),
    });
    // guard (empty) then status recalculation (payment just created)
    mockDb.invoicePayment.findMany
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        { id: "pay-1", amountPence: BigInt(50_000), status: "COMPLETED" },
      ]);

    const result = await bulkAcceptGreen("owner-1", "biz-1");

    expect(result).toEqual({ matched: 1, suggested: 0, skipped: 0 });
    expect(mockDb.invoicePayment.create).toHaveBeenCalledTimes(1);
    expect(mockDb.invoice.update).toHaveBeenCalled();
  });

  it("leaves near-miss (BLUE) candidates for review instead of matching", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([creditTx]);
    mockDb.invoice.findMany.mockResolvedValueOnce([
      {
        id: "inv-1",
        invoiceNumber: "INV-00001-2026",
        title: "Plumbing work",
        grandTotalPence: BigInt(50_100), // £1 short of the payment — close, not exact
        issuedAt: new Date("2026-01-10"),
        dueAt: new Date("2026-02-01"),
        billToName: null,
        client: null,
        payments: [],
      },
    ]);

    const result = await bulkAcceptGreen("owner-1", "biz-1");

    expect(result).toEqual({ matched: 0, suggested: 1, skipped: 0 });
    expect(mockDb.invoicePayment.create).not.toHaveBeenCalled();
    expect(mockDb.bankTransaction.findFirst).not.toHaveBeenCalled();
  });

  it("skips credits with no open-invoice candidates", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([creditTx]);
    mockDb.invoice.findMany.mockResolvedValueOnce([]);

    const result = await bulkAcceptGreen("owner-1", "biz-1");

    expect(result).toEqual({ matched: 0, suggested: 0, skipped: 1 });
    expect(mockDb.businessExpense.findMany).not.toHaveBeenCalled();
  });

  it("returns zeros when there is nothing unmatched", async () => {
    mockDb.bankTransaction.findMany.mockResolvedValueOnce([]);

    const result = await bulkAcceptGreen("owner-1", "biz-1");

    expect(result).toEqual({ matched: 0, suggested: 0, skipped: 0 });
    expect(mockDb.invoice.findMany).not.toHaveBeenCalled();
  });
});

describe("ignoreTransaction", () => {
  const baseTx = {
    id: "bt-1",
    businessId: "biz-1",
    bankImportId: "bi-1",
    date: new Date("2026-01-15"),
    description: "Bank fee",
    amountPence: BigInt(-500),
    reference: null,
    matchedExpenseId: null,
    matchedInvoiceId: null,
    matchedAt: null,
    createdAt: new Date(),
  };

  it("returns 404 when transaction not found", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce(null);

    await expect(ignoreTransaction("owner-1", "biz-1", "bt-999")).rejects.toThrow("Bank transaction not found");
  });

  it("rejects matched transactions", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({ ...baseTx, status: "MATCHED" });

    await expect(ignoreTransaction("owner-1", "biz-1", "bt-1")).rejects.toThrow("Only unmatched transactions can be ignored");
  });

  it("rejects already-ignored transactions", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({ ...baseTx, status: "IGNORED" });

    await expect(ignoreTransaction("owner-1", "biz-1", "bt-1")).rejects.toThrow("Transaction is already ignored");
  });

  it("sets status to IGNORED", async () => {
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({ ...baseTx, status: "UNMATCHED" })
      .mockResolvedValueOnce({ ...baseTx, status: "IGNORED" });
    mockDb.bankTransaction.update.mockResolvedValueOnce({ ...baseTx, status: "IGNORED" });

    const result = await ignoreTransaction("owner-1", "biz-1", "bt-1");

    expect(result.status).toBe("IGNORED");
    expect(mockDb.bankTransaction.update).toHaveBeenCalledWith({
      where: { id: "bt-1" },
      data: { status: "IGNORED" },
    });
  });
});

describe("restoreTransaction", () => {
  const baseTx = {
    id: "bt-1",
    businessId: "biz-1",
    bankImportId: "bi-1",
    date: new Date("2026-01-15"),
    description: "Bank fee",
    amountPence: BigInt(-500),
    reference: null,
    matchedExpenseId: null,
    matchedInvoiceId: null,
    matchedAt: null,
    createdAt: new Date(),
  };

  it("rejects transactions that are not ignored or on-account", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({ ...baseTx, status: "UNMATCHED" });

    await expect(restoreTransaction("owner-1", "biz-1", "bt-1")).rejects.toThrow("Only ignored or on-account transactions can be restored");
  });

  it("returns status to UNMATCHED", async () => {
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({ ...baseTx, status: "IGNORED" })
      .mockResolvedValueOnce({ ...baseTx, status: "UNMATCHED" });
    mockDb.bankTransaction.update.mockResolvedValueOnce({ ...baseTx, status: "UNMATCHED" });

    const result = await restoreTransaction("owner-1", "biz-1", "bt-1");

    expect(result.status).toBe("UNMATCHED");
    expect(mockDb.bankTransaction.update).toHaveBeenCalledWith({
      where: { id: "bt-1" },
      data: { status: "UNMATCHED" },
    });
  });

  it("releases an on-account credit back to UNMATCHED", async () => {
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({ ...baseTx, status: "ON_ACCOUNT" })
      .mockResolvedValueOnce({ ...baseTx, status: "UNMATCHED" });
    mockDb.accountCredit.findFirst.mockResolvedValueOnce({ id: "ac-1", appliedPence: BigInt(0) });

    const result = await restoreTransaction("owner-1", "biz-1", "bt-1");

    expect(result.status).toBe("UNMATCHED");
    expect(mockDb.accountCredit.delete).toHaveBeenCalledWith({ where: { id: "ac-1" } });
    expect(mockDb.bankTransaction.update).toHaveBeenCalledWith({
      where: { id: "bt-1" },
      data: { status: "UNMATCHED" },
    });
  });

  it("rejects releasing a credit that has been applied to invoices", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({ ...baseTx, status: "ON_ACCOUNT" });
    mockDb.accountCredit.findFirst.mockResolvedValueOnce({ id: "ac-1", appliedPence: BigInt(500) });

    await expect(restoreTransaction("owner-1", "biz-1", "bt-1")).rejects.toThrow(
      "already been applied to invoices",
    );
  });
});

describe("parkOnAccount", () => {
  const creditTx = {
    id: "bt-1",
    businessId: "biz-1",
    bankImportId: "bi-1",
    date: new Date("2026-01-15"),
    description: "Deposit from customer",
    amountPence: BigInt(50_000),
    reference: null,
    matchedExpenseId: null,
    matchedInvoiceId: null,
    matchedAt: null,
    createdAt: new Date(),
  };

  it("creates an OPEN AccountCredit and marks the transaction ON_ACCOUNT", async () => {
    mockDb.bankTransaction.findFirst
      .mockResolvedValueOnce({ ...creditTx, status: "UNMATCHED" })
      .mockResolvedValueOnce({ ...creditTx, status: "ON_ACCOUNT" });

    const result = await parkOnAccount("owner-1", "biz-1", "bt-1");

    expect(result.status).toBe("ON_ACCOUNT");
    expect(mockDb.accountCredit.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        businessId: "biz-1",
        organizationId: "org-1",
        amountPence: BigInt(50_000),
        bankTransactionId: "bt-1",
        status: "OPEN",
      }),
    });
    expect(mockDb.bankTransaction.update).toHaveBeenCalledWith({
      where: { id: "bt-1" },
      data: { status: "ON_ACCOUNT" },
    });
  });

  it("rejects outgoing debits", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({ ...creditTx, amountPence: BigInt(-500), status: "UNMATCHED" });

    await expect(parkOnAccount("owner-1", "biz-1", "bt-1")).rejects.toThrow(
      "Only incoming credits can be put on account",
    );
    expect(mockDb.accountCredit.create).not.toHaveBeenCalled();
  });

  it("rejects transactions that are already on account", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({ ...creditTx, status: "ON_ACCOUNT" });

    await expect(parkOnAccount("owner-1", "biz-1", "bt-1")).rejects.toThrow(
      "Transaction is already on account",
    );
  });

  it("rejects matched transactions", async () => {
    mockDb.bankTransaction.findFirst.mockResolvedValueOnce({ ...creditTx, status: "MATCHED" });

    await expect(parkOnAccount("owner-1", "biz-1", "bt-1")).rejects.toThrow(
      "Only unmatched transactions can be put on account",
    );
  });
});

describe("getImport summary (tie-out + aging)", () => {
  const tx = (over: Record<string, unknown>) => ({
    id: "t-x",
    bankImportId: "bi-1",
    description: "line",
    reference: null,
    matchedExpenseId: null,
    matchedInvoiceId: null,
    matchedAt: null,
    createdAt: new Date(),
    ...over,
  });

  it("computes totals, tie-out and aging buckets", async () => {
    mockDb.bankImport.findFirst.mockResolvedValueOnce({
      id: "bi-1",
      businessId: "biz-1",
      originalFilename: "statement.csv",
      transactionCount: 3,
      matchedCount: 1,
      createdAt: new Date(),
      transactions: [
        tx({
          id: "t1",
          date: new Date("2026-01-15"),
          amountPence: BigInt(50_000),
          status: "MATCHED",
          balanceAfterPence: BigInt(150_000),
        }),
        tx({
          id: "t2",
          date: new Date(Date.now() - 100 * 86_400_000),
          amountPence: BigInt(-20_000),
          status: "UNMATCHED",
          balanceAfterPence: BigInt(130_000),
        }),
        tx({
          id: "t3",
          date: new Date("2026-01-16"),
          amountPence: BigInt(-10_000),
          status: "IGNORED",
          balanceAfterPence: BigInt(120_000),
        }),
      ],
    });

    const result = await getImport("owner-1", "biz-1", "bi-1");

    expect(result.summary.totalInPence).toBe(50_000);
    expect(result.summary.totalOutPence).toBe(30_000);
    expect(result.summary.netPence).toBe(20_000);
    expect(result.summary.unmatchedCount).toBe(1);

    // opening 100_000 + net 20_000 = closing 120_000 → ties out
    expect(result.summary.tieOut).toEqual({
      hasBalances: true,
      openingBalancePence: 100_000,
      closingBalancePence: 120_000,
      deltaPence: 0,
    });

    // Only the UNMATCHED row counts; it is 100 days old → 60d+ bucket
    expect(result.summary.aging).toEqual({ d0_7: 0, d8_30: 0, d31_60: 0, d60_plus: 1 });

    // balance flows through the serializer
    expect(result.transactions[0].balanceAfterPence).toBe(150_000);
  });

  it("reports a nonzero delta when statement balances do not tie out", async () => {
    mockDb.bankImport.findFirst.mockResolvedValueOnce({
      id: "bi-1",
      businessId: "biz-1",
      originalFilename: "statement.csv",
      transactionCount: 2,
      matchedCount: 0,
      createdAt: new Date(),
      transactions: [
        tx({
          id: "t1",
          date: new Date("2026-01-15"),
          amountPence: BigInt(50_000),
          status: "UNMATCHED",
          balanceAfterPence: BigInt(150_000),
        }),
        tx({
          id: "t2",
          date: new Date("2026-01-16"),
          amountPence: BigInt(-10_000),
          status: "UNMATCHED",
          balanceAfterPence: BigInt(115_000), // should be 140_000 → gap of 25_000
        }),
      ],
    });

    const result = await getImport("owner-1", "biz-1", "bi-1");

    expect(result.summary.tieOut.deltaPence).toBe(-25_000);
    expect(result.summary.tieOut.hasBalances).toBe(true);
  });

  it("marks tie-out as unavailable when no balance column exists", async () => {
    mockDb.bankImport.findFirst.mockResolvedValueOnce({
      id: "bi-1",
      businessId: "biz-1",
      originalFilename: "statement.csv",
      transactionCount: 1,
      matchedCount: 0,
      createdAt: new Date(),
      transactions: [
        tx({
          id: "t1",
          date: new Date("2026-01-15"),
          amountPence: BigInt(50_000),
          status: "UNMATCHED",
          balanceAfterPence: null,
        }),
      ],
    });

    const result = await getImport("owner-1", "biz-1", "bi-1");

    expect(result.summary.tieOut).toEqual({
      hasBalances: false,
      openingBalancePence: null,
      closingBalancePence: null,
      deltaPence: null,
    });
    expect(result.summary.totalInPence).toBe(50_000);
  });
});
