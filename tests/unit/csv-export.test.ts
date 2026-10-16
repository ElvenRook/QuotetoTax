import { describe, it, expect } from "vitest";
import {
  exportFlonancialQuarter,
  exportFlonancialYearToDate,
  exportGenericQuarter,
  exportGenericYearToDate,
  exportCsv,
} from "@/lib/export/csv-export";
import type { QuarterSummary, YearToDateSummary } from "@/lib/calc/quarterly";

const makeQuarter = (overrides: Partial<QuarterSummary> = {}): QuarterSummary => ({
  taxYear: 2026,
  quarter: 1,
  startDate: "2026-04-06T00:00:00.000Z",
  endDate: "2026-07-05T23:59:59.999Z",
  deadline: "2026-08-07T23:59:59.999Z",
  status: "SUBMITTED",
  incomePence: 500000, // £5,000.00
  invoiceCount: 3,
  vatAdjustmentPence: 0,
  expenseCategories: [
    { hmrcCategoryId: "cat1", hmrcCategoryName: "Raw materials", hmrcCategoryCode: "materials", amountPence: 100000 },
    { hmrcCategoryId: "cat2", hmrcCategoryName: "Travel and subsistence", hmrcCategoryCode: "travel", amountPence: 50000 },
  ],
  totalExpensesPence: 150000,
  expenseCount: 5,
  netPence: 350000,
  ...overrides,
});

const makeYtd = (): YearToDateSummary => ({
  taxYear: 2026,
  quarters: [
    makeQuarter({ quarter: 1, incomePence: 500000, totalExpensesPence: 150000, netPence: 350000 }),
    makeQuarter({ quarter: 2, incomePence: 600000, totalExpensesPence: 200000, netPence: 400000 }),
    makeQuarter({ quarter: 3, incomePence: 700000, totalExpensesPence: 250000, netPence: 450000 }),
    makeQuarter({ quarter: 4, incomePence: 800000, totalExpensesPence: 300000, netPence: 500000 }),
  ],
  totalIncomePence: 2600000,
  totalExpensesPence: 900000,
  totalVatAdjustmentPence: 0,
  totalNetPence: 1700000,
});

describe("csv-export", () => {
  describe("exportFlonancialQuarter", () => {
    it("generates valid CSV with header and rows", () => {
      const q = makeQuarter();
      const result = exportFlonancialQuarter(q);

      expect(result.csv).toContain("Category,Amount\r\n");
      expect(result.csv).toContain("Turnover,5000.00\r\n");
      expect(result.csv).toContain("Raw materials,1000.00\r\n");
      expect(result.csv).toContain("Travel and subsistence,500.00\r\n");
      expect(result.csv).toContain("Other business income,0.00\r\n");
      expect(result.csv).toContain("Total Expenses,1500.00\r\n");
    });

    it("returns correct filename", () => {
      const q = makeQuarter();
      const result = exportFlonancialQuarter(q);

      expect(result.filename).toBe("flonancial-2026-Q1.csv");
      expect(result.mimeType).toBe("text/csv; charset=utf-8");
    });

    it("handles zero expenses", () => {
      const q = makeQuarter({ expenseCategories: [], totalExpensesPence: 0 });
      const result = exportFlonancialQuarter(q);

      expect(result.csv).toContain("Total Expenses,0.00\r\n");
      expect(result.csv).not.toContain("Raw materials");
    });

    it("handles negative income (credit notes exceed invoices)", () => {
      const q = makeQuarter({ incomePence: -100000 });
      const result = exportFlonancialQuarter(q);

      expect(result.csv).toContain("Turnover,-1000.00\r\n");
    });

    it("sorts expense categories by code", () => {
      const q = makeQuarter({
        expenseCategories: [
          { hmrcCategoryId: "c3", hmrcCategoryName: "Z category", hmrcCategoryCode: "zzz", amountPence: 100 },
          { hmrcCategoryId: "c1", hmrcCategoryName: "A category", hmrcCategoryCode: "aaa", amountPence: 200 },
          { hmrcCategoryId: "c2", hmrcCategoryName: "M category", hmrcCategoryCode: "mmm", amountPence: 300 },
        ],
      });
      const result = exportFlonancialQuarter(q);
      const lines = result.csv.split("\r\n").filter(Boolean);

      // Header at 0, Turnover at 1, then sorted: aaa, mmm, zzz
      expect(lines[2]).toBe("A category,2.00");
      expect(lines[3]).toBe("M category,3.00");
      expect(lines[4]).toBe("Z category,1.00");
    });

    it("escapes CSV fields containing commas", () => {
      const q = makeQuarter({
        expenseCategories: [
          { hmrcCategoryId: "c1", hmrcCategoryName: "Travel, subsistence", hmrcCategoryCode: "travel", amountPence: 50000 },
        ],
      });
      const result = exportFlonancialQuarter(q);

      expect(result.csv).toContain('"Travel, subsistence",500.00');
    });
  });

  describe("exportFlonancialYearToDate", () => {
    it("merges expense categories across all quarters", () => {
      const ytd = makeYtd();
      const result = exportFlonancialYearToDate(ytd);

      // Turnover should be total income: 2600000p = £26,000.00
      expect(result.csv).toContain("Turnover,26000.00\r\n");
      // Each quarter has same categories, so amounts should be summed
      expect(result.csv).toContain("Raw materials,4000.00\r\n");
      expect(result.csv).toContain("Travel and subsistence,2000.00\r\n");
      expect(result.csv).toContain("Total Expenses,9000.00\r\n");
    });

    it("returns correct filename with tax year range", () => {
      const ytd = makeYtd();
      const result = exportFlonancialYearToDate(ytd);

      expect(result.filename).toBe("flonancial-YTD-2026-27.csv");
    });

    it("handles quarters with no expenses", () => {
      const ytd: YearToDateSummary = {
        taxYear: 2026,
        quarters: [
          makeQuarter({ quarter: 1, expenseCategories: [], totalExpensesPence: 0 }),
          makeQuarter({ quarter: 2, expenseCategories: [], totalExpensesPence: 0 }),
          makeQuarter({ quarter: 3, expenseCategories: [], totalExpensesPence: 0 }),
          makeQuarter({ quarter: 4, expenseCategories: [], totalExpensesPence: 0 }),
        ],
        totalIncomePence: 2000000,
        totalExpensesPence: 0,
        totalVatAdjustmentPence: 0,
        totalNetPence: 2000000,
      };
      const result = exportFlonancialYearToDate(ytd);

      expect(result.csv).toContain("Turnover,20000.00\r\n");
      expect(result.csv).toContain("Total Expenses,0.00\r\n");
    });
  });

  describe("exportGenericQuarter", () => {
    it("generates CSV with Type, Category, Amount, Quarter, Tax Year columns", () => {
      const q = makeQuarter();
      const result = exportGenericQuarter(q);

      expect(result.csv).toContain("Type,Category,Amount,Quarter,Tax Year\r\n");
      expect(result.csv).toContain("income,Turnover,5000.00,Q1,2026-27\r\n");
      expect(result.csv).toContain("expense,Raw materials,1000.00,Q1,2026-27\r\n");
      expect(result.csv).toContain("net,Net Profit/Loss,3500.00,Q1,2026-27\r\n");
    });

    it("returns correct filename", () => {
      const q = makeQuarter();
      const result = exportGenericQuarter(q);

      expect(result.filename).toBe("export-2026-Q1.csv");
    });

    it("handles zero expenses", () => {
      const q = makeQuarter({ expenseCategories: [], totalExpensesPence: 0, netPence: 500000 });
      const result = exportGenericQuarter(q);

      expect(result.csv).toContain("income,Turnover,5000.00,Q1,2026-27\r\n");
      expect(result.csv).toContain("net,Net Profit/Loss,5000.00,Q1,2026-27\r\n");
      expect(result.csv).not.toContain("expense,");
    });

    it("escapes CSV fields with commas", () => {
      const q = makeQuarter({
        expenseCategories: [
          { hmrcCategoryId: "c1", hmrcCategoryName: "Office, stationery", hmrcCategoryCode: "office", amountPence: 25000 },
        ],
      });
      const result = exportGenericQuarter(q);

      expect(result.csv).toContain('"Office, stationery",250.00');
    });
  });

  describe("exportGenericYearToDate", () => {
    it("includes quarter-by-quarter breakdown and YTD totals", () => {
      const ytd = makeYtd();
      const result = exportGenericYearToDate(ytd);

      expect(result.csv).toContain("income,Turnover,5000.00,Q1,2026-27");
      expect(result.csv).toContain("income,Turnover,6000.00,Q2,2026-27");
      expect(result.csv).toContain("income,Turnover,7000.00,Q3,2026-27");
      expect(result.csv).toContain("income,Turnover,8000.00,Q4,2026-27");
      expect(result.csv).toContain("income_ytd,Turnover (YTD),26000.00,YTD,2026-27");
      expect(result.csv).toContain("expense_ytd,Total Expenses (YTD),9000.00,YTD,2026-27");
      expect(result.csv).toContain("net_ytd,Net Profit/Loss (YTD),17000.00,YTD,2026-27");
    });

    it("returns correct filename", () => {
      const ytd = makeYtd();
      const result = exportGenericYearToDate(ytd);

      expect(result.filename).toBe("export-YTD-2026-27.csv");
    });
  });

  describe("exportCsv (unified entry point)", () => {
    it("routes to flonancial quarter by default", () => {
      const q = makeQuarter();
      const result = exportCsv(q, "flonancial");

      expect(result.filename).toBe("flonancial-2026-Q1.csv");
      expect(result.csv).toContain("Category,Amount");
    });

    it("routes to generic quarter", () => {
      const q = makeQuarter();
      const result = exportCsv(q, "generic");

      expect(result.filename).toBe("export-2026-Q1.csv");
      expect(result.csv).toContain("Type,Category,Amount");
    });

    it("routes to flonancial YTD", () => {
      const ytd = makeYtd();
      const result = exportCsv(ytd, "flonancial");

      expect(result.filename).toBe("flonancial-YTD-2026-27.csv");
    });

    it("routes to generic YTD", () => {
      const ytd = makeYtd();
      const result = exportCsv(ytd, "generic");

      expect(result.filename).toBe("export-YTD-2026-27.csv");
    });
  });

  describe("money formatting", () => {
    it("formats amounts with exactly 2 decimal places", () => {
      const q = makeQuarter({ incomePence: 12345 }); // £123.45
      const result = exportFlonancialQuarter(q);

      expect(result.csv).toContain("Turnover,123.45\r\n");
    });

    it("handles zero amounts", () => {
      const q = makeQuarter({ incomePence: 0, expenseCategories: [], totalExpensesPence: 0 });
      const result = exportFlonancialQuarter(q);

      expect(result.csv).toContain("Turnover,0.00\r\n");
      expect(result.csv).toContain("Total Expenses,0.00\r\n");
    });

    it("handles large amounts without scientific notation", () => {
      const q = makeQuarter({ incomePence: 100000000 }); // £1,000,000.00
      const result = exportFlonancialQuarter(q);

      expect(result.csv).toContain("Turnover,1000000.00\r\n");
      expect(result.csv).not.toContain("e+");
    });

    it("handles negative amounts", () => {
      const q = makeQuarter({ incomePence: -50000 });
      const result = exportFlonancialQuarter(q);

      expect(result.csv).toContain("Turnover,-500.00\r\n");
    });
  });

  describe("CSV edge cases", () => {
    it("uses CRLF line endings", () => {
      const q = makeQuarter();
      const result = exportFlonancialQuarter(q);

      expect(result.csv.endsWith("\r\n")).toBe(true);
      expect(result.csv).not.toMatch(/[^\r]\n/);
    });

    it("handles empty category names gracefully", () => {
      const q = makeQuarter({
        expenseCategories: [
          { hmrcCategoryId: "c1", hmrcCategoryName: "", hmrcCategoryCode: "xxx", amountPence: 1000 },
        ],
      });
      const result = exportFlonancialQuarter(q);

      expect(result.csv).toContain(",10.00\r\n");
    });
  });
});
