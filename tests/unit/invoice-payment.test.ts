import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  getStripeClient: vi.fn(),
  createCheckoutSession: vi.fn(),
}));

vi.mock("@/server/stripe", () => ({ getStripeClient: mocks.getStripeClient }));
vi.mock("@/server/stripe/checkout", () => ({ createCheckoutSession: mocks.createCheckoutSession }));

import {
  assertInvoicePayable,
  invoiceOutstandingPence,
  startInvoicePayment,
  sumSettledPayments,
} from "@/server/stripe/invoice-payment";

function invoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "inv-1",
    invoiceNumber: "INV-00001",
    currency: "GBP",
    status: "SENT",
    grandTotalPence: 120000n,
    payments: [] as Array<{ amountPence: bigint | number; status?: string | null }>,
    ...overrides,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getStripeClient.mockResolvedValue({ checkout: {} });
  mocks.createCheckoutSession.mockResolvedValue({
    sessionId: "cs_1",
    url: "https://checkout.stripe.test/cs_1",
    expiresAt: new Date("2026-12-04T13:00:00.000Z"),
  });
});

describe("sumSettledPayments / invoiceOutstandingPence", () => {
  it("excludes bounced payments", () => {
    expect(
      sumSettledPayments([
        { amountPence: 1000n, status: "CLEARED" },
        { amountPence: 2000n, status: "PENDING" },
        { amountPence: 5000n, status: "BOUNCED" },
      ]),
    ).toBe(3000);
  });

  it("never returns a negative balance", () => {
    expect(invoiceOutstandingPence(invoice({ payments: [{ amountPence: 200000n }] }))).toBe(0);
  });
});

describe("assertInvoicePayable", () => {
  it.each(["DRAFT", "PAID", "VOID"])("rejects a %s invoice", (status) => {
    expect(() => assertInvoicePayable(invoice({ status }))).toThrow(/cannot be paid/i);
  });

  it("rejects an invoice with nothing outstanding", () => {
    expect(() =>
      assertInvoicePayable(invoice({ status: "PARTIAL", payments: [{ amountPence: 120000n }] })),
    ).toThrow(/fully paid/i);
  });

  it("returns the outstanding balance for a payable invoice", () => {
    expect(
      assertInvoicePayable(
        invoice({ status: "PARTIAL", payments: [{ amountPence: 20000n }, { amountPence: 5000n, status: "BOUNCED" }] }),
      ),
    ).toBe(100000);
  });
});

describe("startInvoicePayment", () => {
  it("charges the server-derived balance with a deterministic idempotency key", async () => {
    const result = await startInvoicePayment({
      businessId: "biz-1",
      clientId: "c-1",
      clientEmail: "client@example.com",
      invoice: invoice({ status: "PARTIAL", payments: [{ amountPence: 20000n }] }),
      successUrl: "https://app.test/s/tok?paid=1#pay",
      cancelUrl: "https://app.test/s/tok?cancelled=1#pay",
    });

    expect(result.amountPence).toBe(100000);
    expect(result.url).toBe("https://checkout.stripe.test/cs_1");
    expect(mocks.createCheckoutSession).toHaveBeenCalledWith(
      expect.objectContaining({
        invoiceId: "inv-1",
        amountPence: 100000,
        currency: "GBP",
        paymentMethod: "card",
        clientEmail: "client@example.com",
        isPartialPayment: false,
        idempotencyKey: "invoice_pay_inv-1_100000_card",
      }),
    );
  });

  it("refuses to charge when Stripe is not configured for the business", async () => {
    mocks.getStripeClient.mockResolvedValue(null);
    await expect(
      startInvoicePayment({
        businessId: "biz-1",
        clientId: "c-1",
        clientEmail: "client@example.com",
        invoice: invoice(),
        successUrl: "https://app.test/s/tok?paid=1#pay",
        cancelUrl: "https://app.test/s/tok?cancelled=1#pay",
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(mocks.createCheckoutSession).not.toHaveBeenCalled();
  });

  it("does not call Stripe for an already-paid invoice", async () => {
    await expect(
      startInvoicePayment({
        businessId: "biz-1",
        clientId: "c-1",
        clientEmail: "client@example.com",
        invoice: invoice({ status: "PAID", payments: [{ amountPence: 120000n }] }),
        successUrl: "https://app.test/s/tok?paid=1#pay",
        cancelUrl: "https://app.test/s/tok?cancelled=1#pay",
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(mocks.createCheckoutSession).not.toHaveBeenCalled();
  });
});
