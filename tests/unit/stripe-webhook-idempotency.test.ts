import { describe, expect, it, vi, beforeEach } from "vitest";
import { Prisma } from "@prisma/client";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const dbMock = vi.hoisted(() => {
  const seen = new Set<string>();
  return {
    $transaction: vi.fn((fn: (tx: typeof dbMock) => Promise<unknown>) => fn(dbMock)),
    invoicePayment: {
      findFirst: vi.fn(),
      create: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
      update: vi.fn(),
    },
    invoice: {
      findFirst: vi.fn(),
      update: vi.fn(),
    },
    business: {
      findFirst: vi.fn(),
    },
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
vi.mock("@/lib/env", () => ({
  env: { stripeWebhookSecret: "whsec_test" },
}));

// Mock webhook dispatch (fire-and-forget, we just verify it's called)
vi.mock("@/server/webhooks", () => ({
  dispatchWebhookEvent: vi.fn().mockResolvedValue(undefined),
}));

// PAY-05: recordStripePayment fires reminder cancellation on PAID transition
vi.mock("@/server/reminders", () => ({
  cancelRemindersForInvoice: vi.fn().mockResolvedValue(undefined),
}));

// Mock Stripe SDK
vi.mock("stripe", () => {
  return {
    default: class MockStripe {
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
                businessId: "biz-1",
              },
            },
          },
          id: "evt_test_123",
        }),
      };
    },
  };
});

import { handleStripeWebhook } from "@/server/stripe/webhooks";

describe("Stripe webhook idempotency", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    dbMock.$transaction.mockImplementation((fn: (tx: typeof dbMock) => Promise<unknown>) => fn(dbMock));
    dbMock.processedWebhookEvent.__reset();
  });

  describe("V1: unique constraint on stripePaymentIntentId", () => {
    it("handles P2002 unique constraint violation gracefully", async () => {
      // First call succeeds
      dbMock.invoicePayment.findFirst.mockResolvedValue(null);
      dbMock.invoice.findFirst.mockResolvedValue({
        id: "inv-1",
        businessId: "biz-1",
        grandTotalPence: BigInt(5000),
        status: "SENT",
        paidAt: null,
        payments: [],
      });
      dbMock.invoicePayment.create.mockResolvedValue({ id: "pay-1" });
      dbMock.invoice.update.mockResolvedValue({});
      dbMock.business.findFirst.mockResolvedValue({ ownerId: "user-1" });

      const event = {
        id: "evt_1",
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
              businessId: "biz-1",
            },
          },
        },
      } as never;

      const result1 = await handleStripeWebhook(event);
      expect(result1.handled).toBe(true);
      expect(result1.message).toContain("Payment recorded");

      // Second call with same event ID — skipped by in-memory dedup
      const result2 = await handleStripeWebhook(event);
      expect(result2.message).toContain("Duplicate event");
    });

    it("handles P2002 error from concurrent transactions", async () => {
      // Mock create to throw P2002 (unique constraint violation)
      const p2002Error = new Prisma.PrismaClientKnownRequestError(
        "Unique constraint failed",
        { code: "P2002", clientVersion: "6.19.3", meta: { target: ["stripePaymentIntentId"] } },
      );
      dbMock.invoicePayment.findFirst.mockResolvedValue(null);
      dbMock.invoice.findFirst.mockResolvedValue({
        id: "inv-1",
        businessId: "biz-1",
        grandTotalPence: BigInt(5000),
        status: "SENT",
        paidAt: null,
        payments: [],
      });
      dbMock.invoicePayment.create.mockRejectedValue(p2002Error);

      const event = {
        id: "evt_concurrent_1",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_test_concurrent",
            payment_intent: "pi_concurrent",
            payment_status: "paid",
            amount_total: 5000,
            metadata: {
              invoiceId: "inv-1",
              invoiceNumber: "INV-00001",
              businessId: "biz-1",
            },
          },
        },
      } as never;

      const result = await handleStripeWebhook(event);
      expect(result.handled).toBe(true);
      expect(result.message).toContain("already recorded");
    });
  });

  describe("WH-01: transient failures must not poison the dedup cache", () => {
    it("processes Stripe's retry after the first attempt throws", async () => {
      dbMock.invoicePayment.findFirst.mockResolvedValue(null);
      dbMock.invoice.findFirst.mockResolvedValue({
        id: "inv-1",
        businessId: "biz-1",
        grandTotalPence: BigInt(5000),
        status: "SENT",
        paidAt: null,
        payments: [],
      });
      dbMock.business.findFirst.mockResolvedValue({ ownerId: "user-1" });
      // First delivery fails transiently (e.g. DB connection reset)
      dbMock.invoicePayment.create.mockRejectedValueOnce(new Error("connection reset"));

      const event = {
        id: "evt_wh01_retry",
        type: "checkout.session.completed",
        data: {
          object: {
            id: "cs_wh01",
            payment_intent: "pi_wh01",
            payment_status: "paid",
            amount_total: 5000,
            metadata: {
              invoiceId: "inv-1",
              invoiceNumber: "INV-00001",
              businessId: "biz-1",
            },
          },
        },
      } as never;

      await expect(handleStripeWebhook(event)).rejects.toThrow("connection reset");

      // Stripe retries the same event id — before the fix this returned
      // "Duplicate event … skipping" for the whole dedup TTL (1h), dropping
      // the payment. The seen-mark must have been rolled back on throw.
      dbMock.invoicePayment.create.mockResolvedValue({ id: "pay-1" });
      dbMock.invoice.update.mockResolvedValue({});

      const retry = await handleStripeWebhook(event);
      expect(retry.message).not.toContain("Duplicate");
      expect(retry.message).toContain("Payment recorded");
    });
  });

  describe("V3: charge.refunded -> negative ledger row", () => {
    const paymentRow = (notes: string) => ({
      id: "pay-1",
      invoiceId: "inv-1",
      businessId: "biz-1",
      stripePaymentIntentId: "pi_refund_test",
      recordedById: "user-1",
      notes,
    });

    const paidInvoice = {
      id: "inv-1",
      businessId: "biz-1",
      grandTotalPence: BigInt(5000),
      status: "PAID",
      paidAt: new Date("2026-09-01T00:00:00.000Z"),
      dueAt: null,
      payments: [{ amountPence: BigInt(5000), status: "CLEARED" }],
    };

    const refundEvent = (eventId: string, amountRefunded: number) =>
      ({
        id: eventId,
        type: "charge.refunded",
        data: {
          object: {
            id: "ch_refund_test",
            payment_intent: "pi_refund_test",
            amount_refunded: amountRefunded,
          },
        },
      }) as never;

    it("records a negative refund row and annotates the original payment", async () => {
      dbMock.invoicePayment.findFirst.mockImplementation((args: { where: Record<string, unknown> }) =>
        args.where.stripePaymentIntentId
          ? Promise.resolve(paymentRow("Original notes"))
          : Promise.resolve(null), // no existing refund row
      );
      dbMock.invoice.findFirst.mockResolvedValue(paidInvoice);
      dbMock.invoicePayment.update.mockResolvedValue({});
      dbMock.invoice.update.mockResolvedValue({});

      const result = await handleStripeWebhook(refundEvent("evt_refund_first", 5000));

      expect(result.handled).toBe(true);
      expect(result.message).toContain("Refund of");
      // PAY-03: refund is a negative ledger entry keyed by payment intent
      expect(dbMock.invoicePayment.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            invoiceId: "inv-1",
            businessId: "biz-1",
            amountPence: BigInt(-5000),
            method: "refund",
            reference: "pi_refund_test",
            recordedById: "user-1",
          }),
        }),
      );
      // original payment annotated with the Refunded marker
      expect(dbMock.invoicePayment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "pay-1" },
          data: expect.objectContaining({ notes: expect.stringContaining("Refunded:") }),
        }),
      );
    });

    it("re-delivery converges instead of double-applying the refund", async () => {
      dbMock.invoicePayment.findFirst.mockImplementation((args: { where: Record<string, unknown> }) =>
        args.where.stripePaymentIntentId
          ? Promise.resolve(paymentRow("Original notes | Refunded: £50.00 (2026-09-16T10:00:00.000Z)"))
          : Promise.resolve({ id: "refund-1", amountPence: BigInt(-5000) }), // cumulative row already exact
      );
      dbMock.invoice.findFirst.mockResolvedValue(paidInvoice);
      dbMock.invoicePayment.update.mockResolvedValue({});
      dbMock.invoice.update.mockResolvedValue({});

      const result = await handleStripeWebhook(refundEvent("evt_refund_redeliver", 5000));

      expect(result.handled).toBe(true);
      expect(result.message).toContain("Refund of");
      // idempotent: no new row, no repeated annotations
      expect(dbMock.invoicePayment.create).not.toHaveBeenCalled();
      expect(dbMock.invoicePayment.update).not.toHaveBeenCalled();
      expect(dbMock.invoice.update).not.toHaveBeenCalled();
    });

    it("converges a partial refund to the new cumulative amount", async () => {
      dbMock.invoicePayment.findFirst.mockImplementation((args: { where: Record<string, unknown> }) =>
        args.where.stripePaymentIntentId
          ? Promise.resolve(paymentRow("Original notes | Refunded: £20.00 (2026-09-16T10:00:00.000Z)"))
          : Promise.resolve({ id: "refund-1", amountPence: BigInt(-2000) }), // was -£20
      );
      dbMock.invoice.findFirst.mockResolvedValue(paidInvoice);
      dbMock.invoicePayment.update.mockResolvedValue({});
      dbMock.invoice.update.mockResolvedValue({});

      const result = await handleStripeWebhook(refundEvent("evt_refund_partial", 5000)); // now -£50

      expect(result.handled).toBe(true);
      expect(dbMock.invoicePayment.create).not.toHaveBeenCalled();
      expect(dbMock.invoicePayment.update).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: "refund-1" },
          data: expect.objectContaining({ amountPence: BigInt(-5000) }),
        }),
      );
    });

    it("does not record refunds for payment intents outside the ledger", async () => {
      dbMock.invoicePayment.findFirst.mockResolvedValue(null);

      const result = await handleStripeWebhook(refundEvent("evt_refund_orphan", 5000));

      expect(result.handled).toBe(false);
      expect(result.message).toContain("No payment found");
      expect(dbMock.invoicePayment.create).not.toHaveBeenCalled();
      expect(dbMock.invoicePayment.update).not.toHaveBeenCalled();
    });
  });
});
