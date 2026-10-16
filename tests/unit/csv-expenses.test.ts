import { describe, expect, it } from "vitest";
import { parseExpenseCsv, parseAmountToPence, parseVatRateToBp } from "@/lib/csv-expenses";

describe("parseAmountToPence", () => {
  it("converts '15.99' to 1599", () => {
    expect(parseAmountToPence("15.99")).toBe(1599);
  });

  it("converts '£45.00' to 4500", () => {
    expect(parseAmountToPence("£45.00")).toBe(4500);
  });

  it("converts '1,250.50' to 125050", () => {
    expect(parseAmountToPence("1,250.50")).toBe(125050);
  });

  it("converts '100' to 10000", () => {
    expect(parseAmountToPence("100")).toBe(10000);
  });

  it("converts '0.50' to 50", () => {
    expect(parseAmountToPence("0.50")).toBe(50);
  });

  it("converts ' 25 ' to 2500", () => {
    expect(parseAmountToPence(" 25 ")).toBe(2500);
  });
});

describe("parseExpenseCsv", () => {
  it("parses a valid CSV with header mapping", () => {
    const csv = "date,description,amount,category\n2026-04-10,Office paper,15.99,office\n2026-04-12,Fuel,45.00,travel";
    const result = parseExpenseCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows).toHaveLength(2);
    expect(result.rows[0].date).toBe("2026-04-10");
    expect(result.rows[0].description).toBe("Office paper");
    expect(result.rows[0].amount).toBe("15.99");
    expect(result.rows[0].category).toBe("office");
  });

  it("handles DD/MM/YYYY date format", () => {
    const csv = "date,description,amount\n10/04/2026,Printer ink,32.50";
    const result = parseExpenseCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].date).toBe("2026-04-10");
  });

  it("reports missing header fields", () => {
    const csv = "name,price\nPaper,15.99";
    const result = parseExpenseCsv(csv);
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.errors.some((e) => e.column === "date")).toBe(true);
  });

  it("reports empty description", () => {
    const csv = "date,description,amount\n2026-04-10,,15.99";
    const result = parseExpenseCsv(csv);
    expect(result.errors.some((e) => e.column === "description")).toBe(true);
  });

  it("reports invalid amount", () => {
    const csv = "date,description,amount\n2026-04-10,Paper,abc";
    const result = parseExpenseCsv(csv);
    expect(result.errors.some((e) => e.column === "amount")).toBe(true);
  });

  it("reports invalid date format", () => {
    const csv = "date,description,amount\nnot-a-date,Paper,15.99";
    const result = parseExpenseCsv(csv);
    expect(result.errors.some((e) => e.column === "date")).toBe(true);
  });

  it("rejects empty CSV", () => {
    const result = parseExpenseCsv("");
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.rows).toHaveLength(0);
  });

  it("rejects header-only CSV", () => {
    const result = parseExpenseCsv("date,description,amount");
    expect(result.errors.length).toBeGreaterThan(0);
    expect(result.rows).toHaveLength(0);
  });

  it("auto-maps synonym headers", () => {
    const csv = "when,narrative,amt,cat\n2026-04-10,Lunch,12.50,other";
    const result = parseExpenseCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].date).toBe("2026-04-10");
    expect(result.rows[0].description).toBe("Lunch");
    expect(result.rows[0].amount).toBe("12.50");
    expect(result.rows[0].category).toBe("other");
  });

  it("strips BOM from CSV", () => {
    const csv = "﻿date,description,amount\n2026-04-10,Paper,15.99";
    const result = parseExpenseCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows).toHaveLength(1);
  });

  it("maps a vat_rate column and carries values through", () => {
    const csv = "date,description,amount,vat_rate\n2026-04-10,Office paper,15.99,20\n2026-04-12,Fuel,45.00,20%";
    const result = parseExpenseCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.mapping.vat_rate).toBe("vat_rate");
    expect(result.rows[0].vat_rate).toBe("20");
    expect(result.rows[1].vat_rate).toBe("20%");
  });

  it("maps vat synonyms (vat, vat %)", () => {
    const csv = "date,description,amount,vat %\n2026-04-10,Coffee,3.50,20";
    const result = parseExpenseCsv(csv);
    expect(result.errors).toHaveLength(0);
    expect(result.rows[0].vat_rate).toBe("20");
  });

  it("defaults vat_rate to empty when the column is absent", () => {
    const csv = "date,description,amount\n2026-04-10,Paper,15.99";
    const result = parseExpenseCsv(csv);
    expect(result.rows[0].vat_rate).toBe("");
    expect(result.mapping.vat_rate).toBeNull();
  });

  it("reports invalid vat_rate values", () => {
    const csv = "date,description,amount,vat_rate\n2026-04-10,Paper,15.99,twenty";
    const result = parseExpenseCsv(csv);
    expect(result.errors.some((e) => e.column === "vat_rate")).toBe(true);
  });
});

describe("parseVatRateToBp", () => {
  it("parses plain percentages to basis points", () => {
    expect(parseVatRateToBp("20")).toBe(2000);
    expect(parseVatRateToBp("5")).toBe(500);
    expect(parseVatRateToBp("0")).toBe(0);
  });

  it("parses percent-sign values", () => {
    expect(parseVatRateToBp("20%")).toBe(2000);
    expect(parseVatRateToBp("5.0%")).toBe(500);
  });

  it("returns null for empty cells", () => {
    expect(parseVatRateToBp("")).toBeNull();
    expect(parseVatRateToBp("   ")).toBeNull();
  });

  it("returns null for unparseable or out-of-range values", () => {
    expect(parseVatRateToBp("abc")).toBeNull();
    expect(parseVatRateToBp("20x")).toBeNull();
    expect(parseVatRateToBp("-5")).toBeNull();
    expect(parseVatRateToBp("120")).toBeNull();
  });
});
