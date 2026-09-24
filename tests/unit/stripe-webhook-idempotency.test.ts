import { describe, expect, it, vi, beforeEach } from "vitest";
import { Prisma } from "@prisma/client";

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

const dbMock = vi.hoisted(() => ({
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
}));

vi.mock("@/server/db", () => ({ db: dbMock }));
vi.mock("@/lib/env", () => ({
  env: { stripeWebhookSecret: "whsec_test" },
}));

// Mock webhook dispatch (fire-and-forget, we just verify it's called)
vi.mock("@/server/webhooks", () => ({
  dispatchWebhookEvent: vi.fn().mockResolvedValue(undefined),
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

  describe("V3: charge.refunded idempotency", () => {
    it("skips duplicate refund notes", async () => {
      // Payment already has a refund note
      dbMock.invoicePayment.findFirst.mockResolvedValue({
        id: "pay-1",
        stripePaymentIntentId: "pi_refund_test",
        notes: "Original notes | Refunded: £50.00 (2026-09-16T10:00:00.000Z)",
      });

      const event = {
        id: "evt_refund_1",
        type: "charge.refunded",
        data: {
          object: {
            payment_intent: "pi_refund_test",
            amount_refunded: 5000,
          },
        },
      } as never;

      const result = await handleStripeWebhook(event);
      expect(result.handled).toBe(true);
      expect(result.message).toContain("already recorded");
      // Should NOT have called update (no duplicate note)
      expect(dbMock.invoicePayment.update).not.toHaveBeenCalled();
    });

    it("records refund note on first occurrence", async () => {
      // Payment has no refund note yet
      dbMock.invoicePayment.findFirst.mockResolvedValue({
        id: "pay-1",
        stripePaymentIntentId: "pi_refund_first",
        notes: "Original notes",
      });
      dbMock.invoicePayment.update.mockResolvedValue({});

      const event = {
        id: "evt_refund_first",
        type: "charge.refunded",
        data: {
          object: {
            payment_intent: "pi_refund_first",
            amount_refunded: 5000,
          },
        },
      } as never;

      const result = await handleStripeWebhook(event);
      expect(result.handled).toBe(true);
      expect(result.message).toContain("Refund recorded");
      expect(dbMock.invoicePayment.update).toHaveBeenCalledOnce();
    });
  });
});
