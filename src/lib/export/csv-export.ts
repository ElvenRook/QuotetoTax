/**
 * CSV export engine for HMRC MTD bridging.
 *
 * Generates flonancial-compatible CSV files from quarterly/YearToDate
 * summary data.  Also supports a generic CSV format for other bridging
 * software.
 *
 * Flonancial expects:
 *   - One row per HMRC category (or "Turnover" for income)
 *   - Header row: Category, Amount
 *   - Amounts in pounds with 2 decimal places (e.g. 18400.00)
 *   - No BOM, UTF-8 encoding
 *
 * Generic format:
 *   - Category, Amount, Type (income/expense/net)
 *   - Quarter totals and category breakdowns
 */
import type { QuarterSummary, YearToDateSummary } from "@/lib/calc/quarterly";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ExportFormat = "flonancial" | "generic";

export interface ExportResult {
  csv: string;
  filename: string;
  mimeType: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/** Format integer pence as pounds with 2 decimal places (no currency symbol). */
function penceToPounds(pence: number): string {
  const pounds = pence / 100;
  return pounds.toFixed(2);
}

/** Escape a CSV field if it contains commas, quotes, or newlines. */
function escapeCsvField(field: string): string {
  if (/[,"\n\r]/.test(field)) {
    return `"${field.replace(/"/g, '""')}"`;
  }
  return field;
}

/** Format a date range string for filenames (e.g. "2026-Q1"). */
function quarterFilename(taxYear: number, quarter: number): string {
  return `${taxYear}-Q${quarter}`;
}

/** Format a tax year string for YTD filenames (e.g. "2026-27"). */
function taxYearFilename(taxYear: number): string {
  return `${taxYear}-${String(taxYear + 1).slice(2)}`;
}

// ---------------------------------------------------------------------------
// Flonancial format
// ---------------------------------------------------------------------------

/**
 * Build the rows for a single quarter in flonancial format.
 *
 * The flonancial template expects:
 *   Category, Amount
 *   Turnover, <total income>
 *   <Expense category 1>, <amount>
 *   <Expense category 2>, <amount>
 *   ...
 *   Other business income, 0.00
 *   Total Expenses, <total>
 */
function buildFlonancialRows(quarter: QuarterSummary): string[][] {
  const rows: string[][] = [];

  // Header
  rows.push(["Category", "Amount"]);

  // Turnover (income)
  rows.push(["Turnover", penceToPounds(quarter.incomePence)]);

  // Expense categories (sorted by category code for consistency)
  const sortedExpenses = [...quarter.expenseCategories].sort((a, b) =>
    a.hmrcCategoryCode.localeCompare(b.hmrcCategoryCode),
  );

  for (const exp of sortedExpenses) {
    rows.push([exp.hmrcCategoryName, penceToPounds(exp.amountPence)]);
  }

  // Other business income (always 0 in our system — no separate income type)
  rows.push(["Other business income", "0.00"]);

  // Total expenses
  rows.push(["Total Expenses", penceToPounds(quarter.totalExpensesPence)]);

  return rows;
}

/**
 * Generate a flonancial-compatible CSV for a single quarter.
 */
export function exportFlonancialQuarter(quarter: QuarterSummary): ExportResult {
  const rows = buildFlonancialRows(quarter);
  const csv = rows.map((r) => r.map(escapeCsvField).join(",")).join("\r\n") + "\r\n";

  return {
    csv,
    filename: `flonancial-${quarterFilename(quarter.taxYear, quarter.quarter)}.csv`,
    mimeType: "text/csv; charset=utf-8",
  };
}

/**
 * Generate a flonancial-compatible CSV for full year-to-date.
 *
 * Flonancial's YTD format is the same as a single quarter but shows
 * cumulative totals across all four quarters.
 */
export function exportFlonancialYearToDate(ytd: YearToDateSummary): ExportResult {
  const rows: string[][] = [];

  // Header
  rows.push(["Category", "Amount"]);

  // Cumulative turnover
  rows.push(["Turnover", penceToPounds(ytd.totalIncomePence)]);

  // Merge expense categories across all quarters
  const mergedExpenses = new Map<string, { name: string; code: string; amount: number }>();
  for (const q of ytd.quarters) {
    for (const exp of q.expenseCategories) {
      const existing = mergedExpenses.get(exp.hmrcCategoryId);
      if (existing) {
        existing.amount += exp.amountPence;
      } else {
        mergedExpenses.set(exp.hmrcCategoryId, {
          name: exp.hmrcCategoryName,
          code: exp.hmrcCategoryCode,
          amount: exp.amountPence,
        });
      }
    }
  }

  const sortedExpenses = [...mergedExpenses.entries()]
    .map(([, v]) => v)
    .sort((a, b) => a.code.localeCompare(b.code));

  for (const exp of sortedExpenses) {
    rows.push([exp.name, penceToPounds(exp.amount)]);
  }

  // Other business income
  rows.push(["Other business income", "0.00"]);

  // Total expenses
  const totalExpenses = ytd.quarters.reduce((s, q) => s + q.totalExpensesPence, 0);
  rows.push(["Total Expenses", penceToPounds(totalExpenses)]);

  const csv = rows.map((r) => r.map(escapeCsvField).join(",")).join("\r\n") + "\r\n";

  return {
    csv,
    filename: `flonancial-YTD-${taxYearFilename(ytd.taxYear)}.csv`,
    mimeType: "text/csv; charset=utf-8",
  };
}

// ---------------------------------------------------------------------------
// Generic format
// ---------------------------------------------------------------------------

/**
 * Generate a generic CSV for a single quarter — useful for any bridging
 * software that accepts category/amount pairs.
 *
 * Columns: Type, Category, Amount, Quarter, Tax Year
 */
export function exportGenericQuarter(quarter: QuarterSummary): ExportResult {
  const rows: string[][] = [];

  // Header
  rows.push(["Type", "Category", "Amount", "Quarter", "Tax Year"]);

  const qLabel = `Q${quarter.quarter}`;
  const taxYearLabel = `${quarter.taxYear}-${String(quarter.taxYear + 1).slice(2)}`;

  // Income
  rows.push([
    "income",
    "Turnover",
    penceToPounds(quarter.incomePence),
    qLabel,
    taxYearLabel,
  ]);

  // Expenses by category
  for (const exp of quarter.expenseCategories) {
    rows.push([
      "expense",
      exp.hmrcCategoryName,
      penceToPounds(exp.amountPence),
      qLabel,
      taxYearLabel,
    ]);
  }

  // Net
  rows.push([
    "net",
    "Net Profit/Loss",
    penceToPounds(quarter.netPence),
    qLabel,
    taxYearLabel,
  ]);

  const csv = rows.map((r) => r.map(escapeCsvField).join(",")).join("\r\n") + "\r\n";

  return {
    csv,
    filename: `export-${quarterFilename(quarter.taxYear, quarter.quarter)}.csv`,
    mimeType: "text/csv; charset=utf-8",
  };
}

/**
 * Generate a generic CSV for full year-to-date.
 */
export function exportGenericYearToDate(ytd: YearToDateSummary): ExportResult {
  const rows: string[][] = [];

  // Header
  rows.push(["Type", "Category", "Amount", "Quarter", "Tax Year"]);

  const taxYearLabel = `${ytd.taxYear}-${String(ytd.taxYear + 1).slice(2)}`;

  // Quarter-by-quarter breakdown
  for (const q of ytd.quarters) {
    const qLabel = `Q${q.quarter}`;

    rows.push([
      "income",
      "Turnover",
      penceToPounds(q.incomePence),
      qLabel,
      taxYearLabel,
    ]);

    for (const exp of q.expenseCategories) {
      rows.push([
        "expense",
        exp.hmrcCategoryName,
        penceToPounds(exp.amountPence),
        qLabel,
        taxYearLabel,
      ]);
    }

    rows.push([
      "net",
      "Net Profit/Loss",
      penceToPounds(q.netPence),
      qLabel,
      taxYearLabel,
    ]);
  }

  // YTD totals row
  rows.push([
    "income_ytd",
    "Turnover (YTD)",
    penceToPounds(ytd.totalIncomePence),
    "YTD",
    taxYearLabel,
  ]);
  rows.push([
    "expense_ytd",
    "Total Expenses (YTD)",
    penceToPounds(ytd.totalExpensesPence),
    "YTD",
    taxYearLabel,
  ]);
  rows.push([
    "net_ytd",
    "Net Profit/Loss (YTD)",
    penceToPounds(ytd.totalNetPence),
    "YTD",
    taxYearLabel,
  ]);

  const csv = rows.map((r) => r.map(escapeCsvField).join(",")).join("\r\n") + "\r\n";

  return {
    csv,
    filename: `export-YTD-${taxYearFilename(ytd.taxYear)}.csv`,
    mimeType: "text/csv; charset=utf-8",
  };
}

// ---------------------------------------------------------------------------
// Unified entry point
// ---------------------------------------------------------------------------

/**
 * Export a quarter or YTD summary as a CSV file in the specified format.
 */
export function exportCsv(
  data: QuarterSummary | YearToDateSummary,
  format: ExportFormat,
): ExportResult {
  const isYtd = "quarters" in data;
  if (format === "flonancial") {
    return isYtd
      ? exportFlonancialYearToDate(data)
      : exportFlonancialQuarter(data);
  }
  return isYtd ? exportGenericYearToDate(data) : exportGenericQuarter(data);
}
