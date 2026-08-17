import { describe, expect, it } from "vitest";
import { fillEmailTemplate } from "@/components/quote/useEmailDefaults";

describe("fillEmailTemplate — {TOKEN} placeholder filling", () => {
  it("replaces known tokens", () => {
    expect(fillEmailTemplate("Dear {CLIENT_NAME}, please find {QUOTE_NUMBER}", {
      CLIENT_NAME: "Jane Smith",
      QUOTE_NUMBER: "QT-00001-2026",
    })).toBe("Dear Jane Smith, please find QT-00001-2026");
  });

  it("leaves unknown tokens untouched", () => {
    expect(fillEmailTemplate("Invoice {INVOICE_NUMBER} — {MISSING}", { INVOICE_NUMBER: "INV-9" })).toBe(
      "Invoice INV-9 — {MISSING}",
    );
  });

  it("fills the same token everywhere it appears", () => {
    expect(fillEmailTemplate("{BUSINESS_NAME}: {BUSINESS_NAME}", { BUSINESS_NAME: "Acme Roofing Ltd" })).toBe(
      "Acme Roofing Ltd: Acme Roofing Ltd",
    );
  });

  it("handles multi-line messages", () => {
    const template = "Dear {CLIENT_NAME},\n\nPlease find attached our invoice {INVOICE_NUMBER}.\n\nKind regards,\n{BUSINESS_NAME}";
    const out = fillEmailTemplate(template, {
      CLIENT_NAME: "Bob",
      INVOICE_NUMBER: "INV-1",
      BUSINESS_NAME: "Acme Ltd",
    });
    expect(out).toContain("Dear Bob,");
    expect(out).toContain("invoice INV-1.");
    expect(out).toContain("Acme Ltd");
  });
});