import { describe, expect, it } from "vitest";
import { businessSettingsUpdateSchema } from "@/lib/validators";

describe("businessSettingsUpdateSchema", () => {
  it("accepts creditNoteNumberFormat", () => {
    const result = businessSettingsUpdateSchema.safeParse({
      creditNoteNumberFormat: "CN-{SEQ:5}-{YYYY}",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.creditNoteNumberFormat).toBe("CN-{SEQ:5}-{YYYY}");
    }
  });

  it("accepts recurringInvoiceRemindDays", () => {
    const result = businessSettingsUpdateSchema.safeParse({
      recurringInvoiceRemindDays: 5,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.recurringInvoiceRemindDays).toBe(5);
    }
  });

  it("accepts recurringInvoiceRemindDays as 0 (no reminder)", () => {
    const result = businessSettingsUpdateSchema.safeParse({
      recurringInvoiceRemindDays: 0,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.recurringInvoiceRemindDays).toBe(0);
    }
  });

  it("rejects recurringInvoiceRemindDays over 365", () => {
    const result = businessSettingsUpdateSchema.safeParse({
      recurringInvoiceRemindDays: 366,
    });
    expect(result.success).toBe(false);
  });

  it("clears creditNoteNumberFormat with empty string", () => {
    const result = businessSettingsUpdateSchema.safeParse({
      creditNoteNumberFormat: "",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.creditNoteNumberFormat).toBe("");
    }
  });

  it("accepts all bank detail fields together", () => {
    const result = businessSettingsUpdateSchema.safeParse({
      bankAccountName: "Acme Roofing Ltd",
      bankSortCode: "12-34-56",
      bankAccountNumber: "12345678",
      bankName: "Barclays",
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.bankAccountName).toBe("Acme Roofing Ltd");
      expect(result.data.bankSortCode).toBe("12-34-56");
      expect(result.data.bankAccountNumber).toBe("12345678");
      expect(result.data.bankName).toBe("Barclays");
    }
  });

  it("clears bank fields with null", () => {
    const result = businessSettingsUpdateSchema.safeParse({
      bankAccountName: null,
      bankSortCode: null,
      bankAccountNumber: null,
      bankName: null,
    });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.bankAccountName).toBeNull();
      expect(result.data.bankSortCode).toBeNull();
      expect(result.data.bankAccountNumber).toBeNull();
      expect(result.data.bankName).toBeNull();
    }
  });

  it("accepts a payment link and clears it with an empty string", () => {
    const set = businessSettingsUpdateSchema.safeParse({
      paymentLinkUrl: "https://buy.stripe.com/test_abc",
    });
    expect(set.success).toBe(true);
    if (set.success) {
      expect(set.data.paymentLinkUrl).toBe("https://buy.stripe.com/test_abc");
    }

    const cleared = businessSettingsUpdateSchema.safeParse({ paymentLinkUrl: "" });
    expect(cleared.success).toBe(true);
    if (cleared.success) {
      expect(cleared.data.paymentLinkUrl).toBeNull();
    }
  });

  it("rejects a payment link with a non-http scheme", () => {
    expect(businessSettingsUpdateSchema.safeParse({ paymentLinkUrl: "javascript:alert(1)" }).success).toBe(false);
  });

  it("accepts invoiceNumberFormat and creditNoteNumberFormat together", () => {
    const result = businessSettingsUpdateSchema.safeParse({
      invoiceNumberFormat: "INV-{SEQ:5}-{YYYY}",
      creditNoteNumberFormat: "CN-{SEQ:5}-{YYYY}",
    });
    expect(result.success).toBe(true);
  });

  it("accepts brandColor as a hex colour", () => {
    const result = businessSettingsUpdateSchema.safeParse({ brandColor: "#00703c" });
    expect(result.success).toBe(true);
    if (result.success) {
      expect(result.data.brandColor).toBe("#00703c");
    }
  });

  it("clears brandColor with null and empty string", () => {
    const fromNull = businessSettingsUpdateSchema.safeParse({ brandColor: null });
    expect(fromNull.success).toBe(true);
    if (fromNull.success) {
      expect(fromNull.data.brandColor).toBeNull();
    }
    const fromEmpty = businessSettingsUpdateSchema.safeParse({ brandColor: "" });
    expect(fromEmpty.success).toBe(true);
    if (fromEmpty.success) {
      expect(fromEmpty.data.brandColor).toBeNull();
    }
  });

  it("rejects brandColor longer than 7 characters", () => {
    const result = businessSettingsUpdateSchema.safeParse({ brandColor: "#12345678" });
    expect(result.success).toBe(false);
  });

  it("accepts a complete settings update", () => {
    const result = businessSettingsUpdateSchema.safeParse({
      currency: "GBP",
      vatRateBp: 2000,
      invoiceNumberFormat: "INV-{SEQ:5}-{YYYY}",
      creditNoteNumberFormat: "CN-{SEQ:5}-{YYYY}",
      recurringInvoiceRemindDays: 3,
      bankAccountName: "Acme Roofing Ltd",
      bankSortCode: "12-34-56",
      bankAccountNumber: "12345678",
      bankName: "Barclays",
      aiPrivacyMode: false,
      brandColor: "#1d70b8",
    });
    expect(result.success).toBe(true);
  });
});
