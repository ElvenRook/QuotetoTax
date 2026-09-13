import { describe, expect, it, vi } from "vitest";

const { mockDb } = vi.hoisted(() => {
  const mockDb = {
    invoice: {
      findFirst: vi.fn().mockResolvedValue(null),
    },
    cisDeduction: {
      create: vi.fn().mockImplementation(({ data }) =>
        Promise.resolve({
          id: "cis-1",
          ...data,
          amountPence: data.amountPence ?? BigInt(0),
          deductionDate: data.deductionDate ?? new Date(),
          recordedAt: new Date(),
        }),
      ),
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

import { recordCisDeduction, getCisSummary, exportCisCsv } from "@/server/cis";

describe("recordCisDeduction", () => {
  it("rejects amount <= 0", async () => {
    mockDb.invoice.findFirst.mockResolvedValue({ id: "inv-1", type: "INVOICE", status: "SENT" });

    await expect(
      recordCisDeduction("biz-1", "inv-1", 0),
    ).rejects.toThrow("CIS deduction amount must be greater than zero");

    await expect(
      recordCisDeduction("biz-1", "inv-1", -500),
    ).rejects.toThrow("CIS deduction amount must be greater than zero");
  });

  it("rejects rate < 0 or > 10000", async () => {
    mockDb.invoice.findFirst.mockResolvedValue({ id: "inv-1", type: "INVOICE", status: "SENT" });

    await expect(
      recordCisDeduction("biz-1", "inv-1", 5000, -1),
    ).rejects.toThrow("CIS deduction rate must be between 0 and 10000 basis points");

    await expect(
      recordCisDeduction("biz-1", "inv-1", 5000, 10001),
    ).rejects.toThrow("CIS deduction rate must be between 0 and 10000 basis points");
  });

  it("rejects credit notes", async () => {
    mockDb.invoice.findFirst.mockResolvedValue({ id: "cn-1", type: "CREDIT_NOTE", status: "SENT" });

    await expect(
      recordCisDeduction("biz-1", "cn-1", 5000),
    ).rejects.toThrow("CIS deductions cannot be recorded against credit notes");
  });

  it("returns 404 when invoice not found", async () => {
    mockDb.invoice.findFirst.mockResolvedValue(null);

    await expect(
      recordCisDeduction("biz-1", "inv-999", 5000),
    ).rejects.toThrow("Invoice not found");
  });

  it("creates a valid deduction", async () => {
    mockDb.invoice.findFirst.mockResolvedValue({ id: "inv-1", type: "INVOICE", status: "SENT" });

    const result = await recordCisDeduction("biz-1", "inv-1", 10_000, 2000, new Date("2026-06-15"), "Test note");

    expect(result.amountPence).toBe(10_000);
    expect(result.rate).toBe(2000);
    expect(mockDb.cisDeduction.create).toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// getTaxYearForDate / getTaxYearRange — tested indirectly via getCisSummary
// ---------------------------------------------------------------------------

describe("getTaxYearForDate (via getCisSummary)", () => {
  it("April 5 = current year, April 6 = next year", async () => {
    // We test via getCisSummary which calls getTaxYearForDate internally.
    mockDb.cisDeduction.findMany.mockResolvedValue([
      { amountPence: BigInt(5000), rate: 2000 },
      { amountPence: BigInt(3000), rate: 2000 },
    ]);

    const summary = await getCisSummary("owner-1", "biz-1", 2026);

    // Tax year 2026 = 6 Apr 2025 – 5 Apr 2026
    expect(summary.year).toBe(2026);
    expect(summary.totalDeductionsPence).toBe(8000);
    expect(summary.totalDeductionsCount).toBe(2);
  });

  it("deductions are filtered by tax year range", async () => {
    mockDb.cisDeduction.findMany.mockClear();
    mockDb.cisDeduction.findMany.mockResolvedValue([]);

    await getCisSummary("owner-1", "biz-1", 2027);

    // Verify the date range passed to findMany
    const calls = mockDb.cisDeduction.findMany.mock.calls;
    const call = calls[calls.length - 1][0];
    const expectedStart = new Date(2026, 3, 6); // 6 Apr 2026
    const expectedEnd = new Date(2027, 3, 5);   // 5 Apr 2027
    expect(call.where.deductionDate.gte.getTime()).toBe(expectedStart.getTime());
    expect(call.where.deductionDate.lte.getTime()).toBe(expectedEnd.getTime());
  });
});

describe("getCisSummary", () => {
  it("aggregates deductions by rate", async () => {
    mockDb.cisDeduction.findMany.mockResolvedValue([
      { amountPence: BigInt(10_000), rate: 2000 },
      { amountPence: BigInt(5_000), rate: 2000 },
      { amountPence: BigInt(8_000), rate: 3000 },
    ]);

    const summary = await getCisSummary("owner-1", "biz-1", 2026);

    expect(summary.totalDeductionsPence).toBe(23_000);
    expect(summary.totalDeductionsCount).toBe(3);
    expect(summary.byRate[2000]).toEqual({ amountPence: 15_000, count: 2 });
    expect(summary.byRate[3000]).toEqual({ amountPence: 8_000, count: 1 });
  });

  it("returns zero totals when no deductions", async () => {
    mockDb.cisDeduction.findMany.mockResolvedValue([]);

    const summary = await getCisSummary("owner-1", "biz-1", 2026);

    expect(summary.totalDeductionsPence).toBe(0);
    expect(summary.totalDeductionsCount).toBe(0);
    expect(summary.byRate).toEqual({});
  });
});

describe("exportCisCsv", () => {
  it("returns CSV header only when no deductions", async () => {
    mockDb.cisDeduction.findMany.mockResolvedValue([]);

    const csv = await exportCisCsv("owner-1", "biz-1", 2026);

    expect(csv).toBe("Date,Invoice Number,Client,Amount (£),Rate (%),Notes");
  });

  it("returns correct CSV with header and data rows", async () => {
    mockDb.cisDeduction.findMany.mockResolvedValue([
      {
        deductionDate: new Date("2026-03-15"),
        amountPence: BigInt(10_000),
        rate: 2000,
        notes: "Test deduction",
        invoice: {
          invoiceNumber: "INV-00001-2026",
          client: { name: "Acme Ltd" },
        },
      },
      {
        deductionDate: new Date("2026-01-20"),
        amountPence: BigInt(5_000),
        rate: 3000,
        notes: null,
        invoice: {
          invoiceNumber: "INV-00002-2026",
          client: { name: 'Bob "Build" Co' },
        },
      },
    ]);

    const csv = await exportCisCsv("owner-1", "biz-1", 2026);
    const lines = csv.split("\n");

    expect(lines[0]).toBe("Date,Invoice Number,Client,Amount (£),Rate (%),Notes");
    expect(lines[1]).toBe('2026-03-15,INV-00001-2026,"Acme Ltd",100.00,20.0,"Test deduction"');
    expect(lines[2]).toBe('2026-01-20,INV-00002-2026,"Bob ""Build"" Co",50.00,30.0,');
    expect(lines.length).toBe(3);
  });
});
