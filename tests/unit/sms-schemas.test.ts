import { describe, expect, it } from "vitest";
import { sendQuoteSmsSchema, sendInvoiceSmsSchema, testSmsSchema } from "@/lib/validators";

// ---------------------------------------------------------------------------
// IV-03 — SMS request schemas: E.164-shaped recipients only, bounded numbers,
// and shareUrl stripped (the server always mints the share link itself).
// ---------------------------------------------------------------------------

describe("SMS schemas (IV-03)", () => {
  it("accepts toE164-normalised recipients", () => {
    expect(sendQuoteSmsSchema.parse({ to: "447700900123" }).to).toBe("447700900123");
    expect(sendQuoteSmsSchema.parse({ to: "+447700900123" }).to).toBe("447700900123");
    expect(sendInvoiceSmsSchema.parse({ to: "447700900123" }).to).toBe("447700900123");
    expect(testSmsSchema.parse({ to: "+447700900123" }).to).toBe("447700900123");
  });

  it("normalises UK local-format input", () => {
    expect(testSmsSchema.parse({ to: "07700 900123" }).to).toBe("447700900123");
    expect(sendQuoteSmsSchema.parse({ to: "07700900123" }).to).toBe("447700900123");
  });

  it("rejects non-phones", () => {
    expect(sendQuoteSmsSchema.safeParse({ to: "not-a-phone" }).success).toBe(false);
    expect(sendQuoteSmsSchema.safeParse({ to: "123" }).success).toBe(false);
    expect(sendQuoteSmsSchema.safeParse({ to: "<script>alert(1)</script>" }).success).toBe(false);
    expect(sendQuoteSmsSchema.safeParse({ to: "" }).success).toBe(false);
    expect(testSmsSchema.safeParse({ to: "=cmd" }).success).toBe(false);
  });

  it("strips a client-supplied shareUrl", () => {
    const parsed = sendQuoteSmsSchema.parse({
      to: "447700900123",
      shareUrl: "https://evil.example/phish",
    });
    expect("shareUrl" in parsed).toBe(false);
    const parsedInv = sendInvoiceSmsSchema.parse({
      to: "447700900123",
      shareUrl: "https://evil.example/phish",
    });
    expect("shareUrl" in parsedInv).toBe(false);
  });

  it("bounds quoteNumber / invoiceNumber at 64 chars", () => {
    expect(
      sendQuoteSmsSchema.safeParse({ to: "447700900123", quoteNumber: "x".repeat(65) }).success,
    ).toBe(false);
    expect(
      sendInvoiceSmsSchema.safeParse({ to: "447700900123", invoiceNumber: "x".repeat(65) }).success,
    ).toBe(false);
    expect(
      sendQuoteSmsSchema.safeParse({ to: "447700900123", quoteNumber: "x".repeat(64) }).success,
    ).toBe(true);
  });

  it("requires totalPence to be a non-negative integer", () => {
    expect(sendQuoteSmsSchema.safeParse({ to: "447700900123", totalPence: -1 }).success).toBe(false);
    expect(sendQuoteSmsSchema.safeParse({ to: "447700900123", totalPence: 1.5 }).success).toBe(false);
    expect(sendQuoteSmsSchema.safeParse({ to: "447700900123", totalPence: 12_500 }).success).toBe(true);
    expect(sendInvoiceSmsSchema.safeParse({ to: "447700900123", totalPence: 0 }).success).toBe(true);
  });

  it("keeps quote/invoice number and total optional (route falls back)", () => {
    expect(sendQuoteSmsSchema.safeParse({ to: "447700900123" }).success).toBe(true);
    expect(sendInvoiceSmsSchema.safeParse({ to: "447700900123" }).success).toBe(true);
  });
});
