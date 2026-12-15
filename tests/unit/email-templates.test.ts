import { describe, expect, it } from "vitest";
import {
  hasUnresolvedQuotationTokens,
  looksLikeQuotationTemplate,
  resolveDocumentEmailCopy,
  stripUnfilledTokens,
} from "@/lib/email-templates";

describe("quotation-template guards", () => {
  it("flags unresolved quotation placeholders", () => {
    expect(hasUnresolvedQuotationTokens("Your quotation {QUOTE_NUMBER}")).toBe(true);
    expect(hasUnresolvedQuotationTokens("sign online: {SIGN_URL}")).toBe(true);
    expect(hasUnresolvedQuotationTokens("Invoice INV-00001 for {AMOUNT}")).toBe(false);
  });

  it("recognises quotation-flavoured stored defaults", () => {
    expect(looksLikeQuotationTemplate("Please find attached our quotation.")).toBe(true);
    expect(looksLikeQuotationTemplate("See {QUOTE_NUMBER}")).toBe(true);
    expect(looksLikeQuotationTemplate("Invoice {INVOICE_NUMBER} for {AMOUNT}")).toBe(false);
  });

  it("strips leftover placeholders and tidies spacing", () => {
    expect(stripUnfilledTokens("Your quotation  {QUOTE_NUMBER}")).toBe("Your quotation");
    expect(stripUnfilledTokens("Invoice INV-1 {UNKNOWN}")).toBe("Invoice INV-1");
  });
});

describe("resolveDocumentEmailCopy", () => {
  const vars = {
    INVOICE_NUMBER: "INV-00041-2026",
    CLIENT_NAME: "Mr Smith",
    AMOUNT: "£180.00",
    DUE_DATE: "14 January 2027",
    BUSINESS_NAME: "Acme Roofing Ltd",
  };

  it("falls back to the invoice default when the supplied copy is a quotation template", () => {
    const copy = resolveDocumentEmailCopy({
      subject: "Your quotation {QUOTE_NUMBER}",
      message: "Please find attached our quotation {QUOTE_NUMBER}.\n\nTo accept, sign online: {SIGN_URL}",
      defaultSubject: "Invoice INV-00041-2026",
      defaultMessage: "Dear {CLIENT_NAME},\n\nPlease find attached our invoice {INVOICE_NUMBER} for {AMOUNT}.",
      vars,
    });
    expect(copy.subject).toBe("Invoice INV-00041-2026");
    expect(copy.message).toBe("Dear Mr Smith,\n\nPlease find attached our invoice INV-00041-2026 for £180.00.");
    expect(copy.message).not.toContain("{SIGN_URL}");
    expect(copy.subject).not.toContain("{QUOTE_NUMBER}");
  });

  it("keeps invoice-appropriate custom copy and fills known placeholders", () => {
    const copy = resolveDocumentEmailCopy({
      subject: "Invoice {INVOICE_NUMBER} — due {DUE_DATE}",
      message: "Hi {CLIENT_NAME}, {AMOUNT} is due on {DUE_DATE}. {UNKNOWN}",
      defaultSubject: "unused",
      defaultMessage: "unused",
      vars,
    });
    expect(copy.subject).toBe("Invoice INV-00041-2026 — due 14 January 2027");
    expect(copy.message).toBe("Hi Mr Smith, £180.00 is due on 14 January 2027. {UNKNOWN}");
  });

  it("uses defaults when no copy is supplied", () => {
    const copy = resolveDocumentEmailCopy({
      defaultSubject: "Invoice {INVOICE_NUMBER}",
      defaultMessage: "Dear {CLIENT_NAME},",
      vars,
    });
    expect(copy.subject).toBe("Invoice INV-00041-2026");
    expect(copy.message).toBe("Dear Mr Smith,");
  });
});
