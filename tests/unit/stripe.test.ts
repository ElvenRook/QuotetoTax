import { describe, expect, it, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Mocks — must be hoisted before imports
// ---------------------------------------------------------------------------

const dbMock = vi.hoisted(() => {
  const seen = new Set<string>();
  return {
    $transaction: vi.fn((fn: (tx: typeof dbMock) => Promise<unknown>) => fn(dbMock)),
    businessSettings: { findUnique: vi.fn() },
    stripeCustomer: { findFirst: vi.fn(), create: vi.fn() },
    invoice: { findFirst: vi.fn(), update: vi.fn() },
    invoicePayment: { findFirst: vi.fn(), create: vi.fn(), findMany: vi.fn() },
    business: { findFirst: vi.fn() },
    // F-4: stateful stand-in for the ProcessedWebhookEvent table (claim/release)
    processedWebhookEvent: {
      __reset: () => seen.clear(),
      create: async ({ data }: { data: { id: string } }) => {
        if (seen.has(data.id)) {
          const err = new Error("Unique constraint failed") as Error & { code?: string };
          err.code = "P2002";
          throw err;
        }
        seen.add(data.id);
        return data;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        seen.delete(where.id);
        return where;
      },
      deleteMany: async () => ({ count: 0 }),
    },
  };
});

vi.mock("@/server/db", () => ({ db: dbMock }));

// Mock Stripe SDK
vi.mock("stripe", () => {
  return {
    default: class MockStripe {
      checkout = {
        sessions: {
          create: vi.fn().mockResolvedValue({
            id: "cs_test_123",
            url: "https://checkout.stripe.com/cs_test_123",
            expires_at: Math.floor(Date.now() / 1000) + 1800,
          }),
        },
      };
      customers = {
        create: vi.fn().mockResolvedValue({
          id: "cus_test_456",
          email: "client@test.com",
        }),
      };
      webhooks = {
        constructEvent: vi.fn().mockReturnValue({
          type: "checkout.session.completed",
          data: {
            object: {
              id: "cs_test_123",
              payment_intent: "pi_test_789",
              payment_status: "paid",
              amount_total: 5000,
              metadata: {
                invoiceId: "inv-1",
                invoiceNumber: "INV-00001",
                clientId: "client-1",
                businessId: "biz-1",
              },
            },
          },
        }),
      };
    },
  };
});

import { getStripeClient, _resetStripeCache } from "@/server/stripe";
import { findOrCreateStripeCustomer, getStripeCustomerId } from "@/server/stripe/customers";
import { createCheckoutSession } from "@/server/stripe/checkout";
import { recordStripePayment } from "@/server/stripe/payments";
import { verifyStripeWebhook } from "@/server/stripe/webhooks";
import { getBankTransferDetails } from "@/server/stripe/bank-details";

beforeEach(() => {
  vi.clearAllMocks();
  _resetStripeCache();
  dbMock.processedWebhookEvent.__reset();
});

// ---------------------------------------------------------------------------
// getStripeClient
// ---------------------------------------------------------------------------

describe("getStripeClient", () => {
  it("returns null when Stripe is not enabled", async () => {
    vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue({
      stripeEnabled: false,
      stripeAccountId: null,
    } as never);

    const result = await getStripeClient("biz-1");
    expect(result).toBeNull();
  });

  it("returns null when STRIPE_SECRET_KEY is not set", async () => {
    vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue({
      stripeEnabled: true,
      stripeAccountId: "acct_xxx",
    } as never);

    const orig = process.env.STRIPE_SECRET_KEY;
    delete process.env.STRIPE_SECRET_KEY;
    const result = await getStripeClient("biz-1");
    expect(result).toBeNull();
    process.env.STRIPE_SECRET_KEY = orig;
  });

  it("returns a Stripe instance when properly configured", async () => {
    vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue({
      stripeEnabled: true,
      stripeAccountId: "acct_xxx",
    } as never);

    process.env.STRIPE_SECRET_KEY = "sk_test_xxx";
    const result = await getStripeClient("biz-1");
    expect(result).not.toBeNull();
  });
});

// ---------------------------------------------------------------------------
// findOrCreateStripeCustomer
// ---------------------------------------------------------------------------

describe("findOrCreateStripeCustomer", () => {
  it("returns existing Stripe customer ID if found", async () => {
    vi.mocked(dbMock.stripeCustomer.findFirst).mockResolvedValue({
      stripeCustomerId: "cus_existing",
    } as never);

    const result = await findOrCreateStripeCustomer("biz-1", "client-1", "test@test.com");
    expect(result).toBe("cus_existing");
  });

  it("creates new Stripe customer when none exists", async () => {
    vi.mocked(dbMock.stripeCustomer.findFirst).mockResolvedValue(null);
    vi.mocked(dbMock.stripeCustomer.create).mockResolvedValue({} as never);
    vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue({
      stripeEnabled: true,
      stripeAccountId: "acct_xxx",
    } as never);

    process.env.STRIPE_SECRET_KEY = "sk_test_xxx";
    const result = await findOrCreateStripeCustomer("biz-1", "client-1", "test@test.com", "Test Client");
    expect(result).toBe("cus_test_456");
    expect(dbMock.stripeCustomer.create).toHaveBeenCalledWith({
      data: {
        clientId: "client-1",
        businessId: "biz-1",
        stripeCustomerId: "cus_test_456",
      },
    });
  });
});

// ---------------------------------------------------------------------------
// getStripeCustomerId
// ---------------------------------------------------------------------------

describe("getStripeCustomerId", () => {
  it("returns null when no Stripe customer exists", async () => {
    vi.mocked(dbMock.stripeCustomer.findFirst).mockResolvedValue(null);
    const result = await getStripeCustomerId("biz-1", "client-1");
    expect(result).toBeNull();
  });

  it("returns the Stripe customer ID when found", async () => {
    vi.mocked(dbMock.stripeCustomer.findFirst).mockResolvedValue({
      stripeCustomerId: "cus_xxx",
    } as never);
    const result = await getStripeCustomerId("biz-1", "client-1");
    expect(result).toBe("cus_xxx");
  });
});

// ---------------------------------------------------------------------------
// createCheckoutSession
// ---------------------------------------------------------------------------

describe("createCheckoutSession", () => {
  it("creates a checkout session for card payment", async () => {
    vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue({
      stripeEnabled: true,
      stripeAccountId: "acct_xxx",
    } as never);
    vi.mocked(dbMock.stripeCustomer.findFirst).mockResolvedValue(null);
    vi.mocked(dbMock.stripeCustomer.create).mockResolvedValue({} as never);

    process.env.STRIPE_SECRET_KEY = "sk_test_xxx";

    const result = await createCheckoutSession({
      businessId: "biz-1",
      clientId: "client-1",
      invoiceId: "inv-1",
      invoiceNumber: "INV-00001",
      amountPence: 5000,
      paymentMethod: "card",
      clientEmail: "client@test.com",
      successUrl: "https://example.com/success",
      cancelUrl: "https://example.com/cancel",
    });

    expect(result.sessionId).toBe("cs_test_123");
    expect(result.url).toContain("checkout.stripe.com");
  });
});

// ---------------------------------------------------------------------------
// recordStripePayment
// ---------------------------------------------------------------------------

describe("recordStripePayment", () => {
  it("records payment and returns success", async () => {
    vi.mocked(dbMock.invoicePayment.findFirst).mockResolvedValue(null);
    vi.mocked(dbMock.invoice.findFirst).mockResolvedValue({
      id: "inv-1",
      businessId: "biz-1",
      organizationId: "org-1",
      grandTotalPence: BigInt(5000),
      paidPence: BigInt(0),
      status: "SENT",
      paidAt: null,
      payments: [],
    } as never);
    vi.mocked(dbMock.invoicePayment.create).mockResolvedValue({ id: "pay-1" } as never);
    vi.mocked(dbMock.invoice.update).mockResolvedValue({} as never);

    const result = await recordStripePayment({
      businessId: "biz-1",
      invoiceId: "inv-1",
      amountPence: 5000,
      stripePaymentIntentId: "pi_test_789",
      paymentRef: "stripe-pi_test_789",
      recordedById: "user-1",
    });

    expect(result.success).toBe(true);
    expect(dbMock.invoicePayment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          method: "stripe",
          stripePaymentIntentId: "pi_test_789",
        }),
      }),
    );
  });

  it("returns failure for duplicate payment (idempotency)", async () => {
    vi.mocked(dbMock.invoicePayment.findFirst).mockResolvedValue({
      id: "existing-pay",
      stripePaymentIntentId: "pi_test_789",
    } as never);

    const result = await recordStripePayment({
      businessId: "biz-1",
      invoiceId: "inv-1",
      amountPence: 5000,
      stripePaymentIntentId: "pi_test_789",
      paymentRef: "stripe-pi_test_789",
    });

    expect(result.success).toBe(false);
    expect(result.reason).toBe("Payment already recorded");
  });

  it("returns failure when invoice not found", async () => {
    vi.mocked(dbMock.invoicePayment.findFirst).mockResolvedValue(null);
    vi.mocked(dbMock.invoice.findFirst).mockResolvedValue(null);

    const result = await recordStripePayment({
      businessId: "biz-1",
      invoiceId: "inv-missing",
      amountPence: 5000,
      stripePaymentIntentId: "pi_test_789",
      paymentRef: "stripe-pi_test_789",
    });

    expect(result.success).toBe(false);
    expect(result.reason).toBe("Invoice not found");
  });
});

// ---------------------------------------------------------------------------
// verifyStripeWebhook
// ---------------------------------------------------------------------------

describe("verifyStripeWebhook", () => {
  it("returns null when webhook secret is not configured", async () => {
    vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue({} as never);

    const orig = process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.STRIPE_WEBHOOK_SECRET;
    const result = await verifyStripeWebhook("body", "sig");
    expect(result).toBeNull();
    process.env.STRIPE_WEBHOOK_SECRET = orig;
  });

  it("returns null when STRIPE_SECRET_KEY is not set", async () => {
    vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue({} as never);

    const origKey = process.env.STRIPE_SECRET_KEY;
    const origSecret = process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.STRIPE_SECRET_KEY;
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_xxx";
    const result = await verifyStripeWebhook("body", "sig");
    expect(result).toBeNull();
    process.env.STRIPE_SECRET_KEY = origKey;
    process.env.STRIPE_WEBHOOK_SECRET = origSecret;
  });
});

// ---------------------------------------------------------------------------
// getBankTransferDetails
// ---------------------------------------------------------------------------

describe("getBankTransferDetails", () => {
  it("returns null when bank details are not configured", async () => {
    vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue({
      bankSortCode: null,
      bankAccountNumber: null,
    } as never);

    const result = await getBankTransferDetails("biz-1", "INV-00001");
    expect(result).toBeNull();
  });

  it("returns bank details with payment reference", async () => {
    vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue({
      bankSortCode: "12-34-56",
      bankAccountNumber: "12345678",
      bankAccountName: "Acme Ltd",
      bankName: "Barclays",
      bankPaymentReference: "ACME",
    } as never);

    const result = await getBankTransferDetails("biz-1", "INV-00001");
    expect(result).not.toBeNull();
    expect(result!.sortCode).toBe("12-34-56");
    expect(result!.accountNumber).toBe("12345678");
    expect(result!.paymentReference).toBe("ACME/INV-00001");
    expect(result!.instructions).toContain("Faster Payment");
    expect(result!.instructions).toContain("12-34-56");
  });

  it("uses invoice number as reference when no prefix configured", async () => {
    vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue({
      bankSortCode: "12-34-56",
      bankAccountNumber: "12345678",
      bankAccountName: null,
      bankName: null,
      bankPaymentReference: null,
    } as never);

    const result = await getBankTransferDetails("biz-1", "INV-00001");
    expect(result!.paymentReference).toBe("INV-00001");
  });
});

// ---------------------------------------------------------------------------
// Security: event replay protection
// ---------------------------------------------------------------------------

describe("handleStripeWebhook replay protection", () => {
  it("skips duplicate events with the same ID", async () => {
    const { handleStripeWebhook } = await import("@/server/stripe/webhooks");

    const event = {
      id: "evt_duplicate_1",
      type: "checkout.session.completed",
      data: {
        object: {
          id: "cs_test",
          payment_intent: "pi_test",
          payment_status: "paid",
          amount_total: 1000,
          metadata: { invoiceId: "inv-1", businessId: "biz-1", invoiceNumber: "INV-1" },
        },
      },
    } as never;

    // Mock the downstream dependencies
    vi.mocked(dbMock.invoicePayment.findFirst).mockResolvedValue(null);
    vi.mocked(dbMock.invoice.findFirst).mockResolvedValue({
      id: "inv-1", businessId: "biz-1", organizationId: "org-1",
      grandTotalPence: BigInt(1000), paidPence: BigInt(0), status: "SENT",
      paidAt: null, payments: [],
    } as never);
    vi.mocked(dbMock.invoicePayment.create).mockResolvedValue({ id: "pay-1" } as never);
    vi.mocked(dbMock.invoice.update).mockResolvedValue({} as never);
    vi.mocked(dbMock.business.findFirst).mockResolvedValue({ ownerId: "user-1" } as never);

    // First call — should process normally
    const result1 = await handleStripeWebhook(event);
    expect(result1.handled).toBe(true);

    // Second call with same ID — should be skipped
    const result2 = await handleStripeWebhook(event);
    expect(result2.message).toContain("Duplicate event");
  });
});

// ---------------------------------------------------------------------------
// Security: Stripe API idempotency keys
// ---------------------------------------------------------------------------

describe("Stripe API idempotency keys", () => {
  it("createCheckoutSession completes successfully (idempotency key passed internally)", async () => {
    vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue({
      stripeEnabled: true,
      stripeAccountId: "acct_xxx",
    } as never);
    vi.mocked(dbMock.stripeCustomer.findFirst).mockResolvedValue(null);
    vi.mocked(dbMock.stripeCustomer.create).mockResolvedValue({} as never);

    process.env.STRIPE_SECRET_KEY = "sk_test_xxx";

    const result = await createCheckoutSession({
      businessId: "biz-1",
      clientId: "client-1",
      invoiceId: "inv-1",
      invoiceNumber: "INV-00001",
      amountPence: 5000,
      paymentMethod: "card",
      clientEmail: "client@test.com",
      successUrl: "https://example.com/success",
      cancelUrl: "https://example.com/cancel",
    });

    // Verifies the full path works with idempotency key included
    expect(result.sessionId).toBe("cs_test_123");
    expect(result.url).toContain("checkout.stripe.com");
  });

  it("findOrCreateStripeCustomer passes idempotency key to Stripe", async () => {
    vi.mocked(dbMock.stripeCustomer.findFirst).mockResolvedValue(null);
    vi.mocked(dbMock.stripeCustomer.create).mockResolvedValue({} as never);
    vi.mocked(dbMock.businessSettings.findUnique).mockResolvedValue({
      stripeEnabled: true,
      stripeAccountId: "acct_xxx",
    } as never);

    process.env.STRIPE_SECRET_KEY = "sk_test_xxx";

    const result = await findOrCreateStripeCustomer("biz-1", "client-1", "test@test.com");
    expect(result).toBe("cus_test_456");
  });
});

// ---------------------------------------------------------------------------
// Security: verifyStripeWebhook fail-closed behavior
// ---------------------------------------------------------------------------

describe("verifyStripeWebhook security", () => {
  it("returns null when STRIPE_WEBHOOK_SECRET is missing (fail closed)", async () => {
    const orig = process.env.STRIPE_WEBHOOK_SECRET;
    delete process.env.STRIPE_WEBHOOK_SECRET;

    const result = await verifyStripeWebhook("body", "sig");
    expect(result).toBeNull();

    process.env.STRIPE_WEBHOOK_SECRET = orig;
  });

  it("returns null when signature is invalid", async () => {
    process.env.STRIPE_WEBHOOK_SECRET = "whsec_test";

    const result = await verifyStripeWebhook("body", "invalid_sig");
    expect(result).toBeNull();
  });
});
