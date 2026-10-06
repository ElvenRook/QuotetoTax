import { describe, expect, it } from "vitest";
import { parseBankCsv, parseBankAmount } from "@/lib/csv-bank";

describe("parseBankAmount", () => {
  it("parses '1250.50' to 125050", () => {
    expect(parseBankAmount("1250.50")).toBe(125050);
  });

  it("parses '£1,250.50' to 125050", () => {
    expect(parseBankAmount("£1,250.50")).toBe(125050);
  });

  it("parses '(1,250.50)' to -125050 (parenthesized negative)", () => {
    expect(parseBankAmount("(1,250.50)")).toBe(-125050);
  });

  it("parses '-1250.50' to -125050", () => {
    expect(parseBankAmount("-1250.50")).toBe(-125050);
  });

  it("parses '45.00' to 4500", () => {
    expect(parseBankAmount("45.00")).toBe(4500);
  });

  it("parses '£45.00' to 4500", () => {
    expect(parseBankAmount("£45.00")).toBe(4500);
  });

  it("parses '100' to 10000", () => {
    expect(parseBankAmount("100")).toBe(10000);
  });

  it("parses '0.50' to 50", () => {
    expect(parseBankAmount("0.50")).toBe(50);
  });

  it("parses empty string to 0", () => {
    expect(parseBankAmount("")).toBe(0);
  });

  it("parses ' ' to 0", () => {
    expect(parseBankAmount(" ")).toBe(0);
  });

  it("parses '-' to 0", () => {
    expect(parseBankAmount("-")).toBe(0);
  });

  it("returns null for invalid input", () => {
    expect(parseBankAmount("abc")).toBeNull();
  });

  it("handles amounts without pence", () => {
    expect(parseBankAmount("1250")).toBe(125000);
  });

  it("handles leading/trailing spaces", () => {
    expect(parseBankAmount("  45.00  ")).toBe(4500);
  });
});

describe("parseBankCsv", () => {
  it("parses a standard single-amount CSV", () => {
    const csv = `Date,Description,Amount
15/01/2026,Coffee Shop,-4.50
16/01/2026,Client Payment,1500.00`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].date).toBe("2026-01-15");
    expect(result.rows[0].description).toBe("Coffee Shop");
    expect(result.rows[0].amountPence).toBe(-450);
    expect(result.rows[1].date).toBe("2026-01-16");
    expect(result.rows[1].amountPence).toBe(150000);
    expect(result.hasDebitCreditColumns).toBe(false);
  });

  it("parses a debit/credit dual-column CSV", () => {
    const csv = `Date,Description,Debit,Credit
15/01/2026,Coffee Shop,4.50,
16/01/2026,Client Payment,,1500.00`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].amountPence).toBe(-450);
    expect(result.rows[1].amountPence).toBe(150000);
    expect(result.hasDebitCreditColumns).toBe(true);
  });

  it("handles DD/MM/YYYY date format", () => {
    const csv = `Date,Description,Amount
15/01/2026,Coffee Shop,-4.50`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].date).toBe("2026-01-15");
  });

  it("handles YYYY-MM-DD date format", () => {
    const csv = `Date,Description,Amount
2026-01-15,Coffee Shop,-4.50`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].date).toBe("2026-01-15");
  });

  it("handles DD Mon YYYY date format", () => {
    const csv = `Date,Description,Amount
15 Jan 2026,Coffee Shop,-4.50`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].date).toBe("2026-01-15");
  });

  it("maps common UK bank header synonyms", () => {
    const csv = `Transaction Date,Narrative,Value
15/01/2026,Coffee Shop,-4.50`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].date).toBe("2026-01-15");
    expect(result.rows[0].description).toBe("Coffee Shop");
    expect(result.rows[0].amountPence).toBe(-450);
  });

  it("handles reference column", () => {
    const csv = `Date,Description,Amount,Reference
15/01/2026,Client Payment,1500.00,INV-00123`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].reference).toBe("INV-00123");
  });

  it("handles parenthesized negatives in amount column", () => {
    const csv = `Date,Description,Amount
15/01/2026,Coffee Shop,(4.50)`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].amountPence).toBe(-450);
  });

  it("handles £ prefix in amounts", () => {
    const csv = `Date,Description,Amount
15/01/2026,Client Payment,£1500.00`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].amountPence).toBe(150000);
  });

  it("reports errors for invalid dates", () => {
    const csv = `Date,Description,Amount
not-a-date,Coffee Shop,-4.50`;
    const result = parseBankCsv(csv);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors[0].column).toBe("date");
  });

  it("reports errors for missing required columns", () => {
    const csv = `Name,Price
Coffee,4.50`;
    const result = parseBankCsv(csv);
    expect(result.errors.length).toBeGreaterThan(0);
  });

  it("rejects empty CSV", () => {
    const result = parseBankCsv("");
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.rows).toHaveLength(0);
  });

  it("rejects header-only CSV", () => {
    const result = parseBankCsv("Date,Description,Amount");
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.rows).toHaveLength(0);
  });

  it("strips BOM from CSV", () => {
    const csv = "\uFEFFDate,Description,Amount\n15/01/2026,Coffee Shop,-4.50";
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows).toHaveLength(1);
  });

  it("skips empty rows", () => {
    const csv = `Date,Description,Amount
15/01/2026,Coffee Shop,-4.50

16/01/2026,Client Payment,1500.00`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows).toHaveLength(2);
  });

  it("handles MoneyOut/MoneyIn column names (Monzo)", () => {
    const csv = `Date,Description,MoneyOut,MoneyIn
15/01/2026,Coffee Shop,4.50,
16/01/2026,Salary,,2500.00`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].amountPence).toBe(-450);
    expect(result.rows[1].amountPence).toBe(250000);
  });

  it("handles Withdrawal/Deposit column names (Lloyds)", () => {
    const csv = `Date,Description,Withdrawal,Deposit
15/01/2026,Coffee Shop,4.50,
16/01/2026,Refund,,150.00`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].amountPence).toBe(-450);
    expect(result.rows[1].amountPence).toBe(15000);
  });
});

describe("parseBankCsv — running balance column", () => {
  it("parses a Balance column into balancePence", () => {
    const csv = `Date,Description,Amount,Balance
15/01/2026,Coffee Shop,-4.50,995.50
16/01/2026,Client Payment,1500.00,2495.50`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].balancePence).toBe(99_550);
    expect(result.rows[1].balancePence).toBe(249_550);
  });

  it("keeps empty balance cells as null, never 0", () => {
    const csv = `Date,Description,Amount,Balance
15/01/2026,Coffee Shop,-4.50,
16/01/2026,Client Payment,1500.00,2495.50`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].balancePence).toBeNull();
    expect(result.rows[1].balancePence).toBe(249_550);
  });

  it("returns null balancePence when no balance column exists", () => {
    const csv = `Date,Description,Amount
15/01/2026,Coffee Shop,-4.50`;
    const result = parseBankCsv(csv);
    expect(result.rows[0].balancePence).toBeNull();
  });

  it("recognises Running Balance / Closing Balance headers", () => {
    const csv = `Date,Description,Amount,Running Balance
15/01/2026,Coffee Shop,-4.50,995.50`;
    const result = parseBankCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].balancePence).toBe(99_550);
  });
});
