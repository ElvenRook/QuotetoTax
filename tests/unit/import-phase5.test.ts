import { describe, expect, it } from "vitest";
import { generateErrorCsv } from "@/lib/import-engine/error-recovery";
import { generateTemplateCsv } from "@/lib/import-engine/templates";
import type { ImportType, RowError } from "@/lib/import-engine/types";

// ---------------------------------------------------------------------------
// generateErrorCsv
// ---------------------------------------------------------------------------

describe("error-recovery — generateErrorCsv", () => {
  const sampleCsv = [
    "Name,Email,Phone",
    "Acme,info@acme.co.uk,01171234567",
    "Smith,john@smith.co.uk,01219876543",
    "Jones,,01131234567",
  ].join("\n");

  it("returns empty string when no errors", () => {
    expect(generateErrorCsv(sampleCsv, [])).toBe("");
  });

  it("generates CSV with error column for invalid rows", () => {
    const errors: RowError[] = [
      { row: 4, column: "email", message: "Email is required", value: "" },
    ];
    const result = generateErrorCsv(sampleCsv, errors);
    const lines = result.split("\n");

    // Header row should have _Error column
    expect(lines[0]).toContain("_Error");
    expect(lines[0]).toContain("Name");

    // Only the error row should be included (row 4 = Jones)
    expect(lines.length).toBe(2); // header + 1 error row
    expect(lines[1]).toContain("Jones");
    expect(lines[1]).toContain("[email] Email is required");
  });

  it("collects multiple errors for the same row", () => {
    const errors: RowError[] = [
      { row: 2, column: "name", message: "Name is required", value: "" },
      { row: 2, column: "email", message: "Invalid email", value: "bad" },
    ];
    const result = generateErrorCsv(sampleCsv, errors);
    const lines = result.split("\n");

    expect(lines.length).toBe(2); // header + 1 row
    expect(lines[1]).toContain("[name] Name is required; [email] Invalid email");
  });

  it("handles quoted fields in original CSV", () => {
    const csv = [
      "Name,Description",
      'Acme,"Roof repair, Phase 1"',
      "Smith,Bathroom",
    ].join("\n");
    const errors: RowError[] = [
      { row: 2, column: "name", message: "Error", value: "" },
    ];
    const result = generateErrorCsv(csv, errors);
    const lines = result.split("\n");

    expect(lines.length).toBe(2);
    expect(lines[1]).toContain("Acme");
  });

  it("skips rows with errors that are out of range", () => {
    const errors: RowError[] = [
      { row: 100, column: "name", message: "Error", value: "" },
    ];
    const result = generateErrorCsv(sampleCsv, errors);
    // Only the header is returned (no data rows matched)
    expect(result.startsWith("Name,Email,Phone,_Error")).toBe(true);
  });

  it("returns empty string for CSV with no data rows", () => {
    const errors: RowError[] = [
      { row: 2, column: "name", message: "Error", value: "" },
    ];
    expect(generateErrorCsv("Name,Email", errors)).toBe("");
  });
});

// ---------------------------------------------------------------------------
// generateTemplateCsv — enhanced with example rows
// ---------------------------------------------------------------------------

describe("templates — generateTemplateCsv with example rows", () => {
  const types: ImportType[] = [
    "clients",
    "invoices",
    "quotes",
    "suppliers",
    "mileage",
    "expenses",
    "assets",
    "certificates",
    "calendar",
    "purchase-orders",
  ];

  for (const type of types) {
    it(`generates template CSV for "${type}" with headers and example rows`, () => {
      const csv = generateTemplateCsv(type);
      expect(csv).toBeTruthy();

      const lines = csv.split("\n").filter((l) => l.trim());
      // At least header + 1 example row
      expect(lines.length).toBeGreaterThanOrEqual(2);

      // First line is the header
      const header = lines[0];
      expect(header.length).toBeGreaterThan(0);

      // Required columns should have asterisk
      if (type === "clients") {
        expect(header).toContain("Name*");
      }
      if (type === "invoices") {
        expect(header).toContain("Client Name*");
        expect(header).toContain("Invoice Number*");
      }
    });
  }

  it("includes example data rows with realistic values", () => {
    const csv = generateTemplateCsv("clients");
    const lines = csv.split("\n").filter((l) => l.trim());
    // Should have header + 2 example rows
    expect(lines.length).toBe(3);
    expect(lines[1]).toContain("Acme");
  });

  it("handles invoice full-depth template", () => {
    const csv = generateTemplateCsv("invoices");
    expect(csv).toContain("Client Name*");
    expect(csv).toContain("Total (£)*");
  });
});
