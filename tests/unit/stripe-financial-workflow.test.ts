import { describe, expect, it, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// Section 14 (Payments, Billing & Financial Workflow) regression suite.
// Covers PAY-01 (terminal-state protection), PAY-02 (amount verification /
// overpayment visibility), PAY-03 (refund ledger), PAY-04 (currency match),
// PAY-05 (post-payment side effects), PAY-06 (bounce/clear row-type guard)
// and PAY-07 (dispute audit trail).
// ---------------------------------------------------------------------------

const dbMock = vi.hoisted(() => {
  const seen = new Set<string>();
  return {
    $transaction: vi.fn((fn: (tx: typeof dbMock) => Promise<unknown>) => fn(dbMock)),
    invoicePayment: {
      findFirst: vi.fn(),
      create: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn().mockResolvedValue([]),
    },
    invoice: {
      findFirst: vi.fn(),
      update: vi.fn(),
      findMany: vi.fn(),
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
  env: { stripeWebhookSecret: "whsec_test", appUrl: "http://localhost:3000" },
  assertEnvOk: () => undefined,
}));
vi.mock("@/server/webhooks", () => ({
  dispatchWebhookEvent: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/server/reminders", () => ({
  cancelRemindersForInvoice: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("@/server/email", () => ({
  sendPaymentReceipt: vi.fn().mockResolvedValue(undefined),
  sendInvoiceEmail: vi.fn().mockResolvedValue(undefined),
  sendPreDueReminder: vi.fn().mockResolvedValue(undefined),
}));

import { recordStripePayment, recordStripeRefund } from "@/server/stripe/payments";
import { handleStripeWebhook } from "@/server/stripe/webhooks";
import { bouncePayment, clearPayment } from "@/server/invoices-payments";
import { cancelRemindersForInvoice } from "@/server/reminders";
import { dispatchWebhookEvent } from "@/server/webhooks";

const NOW = new Date("2026-09-01T00:00:00.000Z");
const PAST_DUE = new Date("2026-08-01T00:00:00.000Z");

type SeedPayment = { amountPence: bigint; status?: string };

function baseInvoice(overrides: Record<string, unknown> = {}) {
  return {
    id: "inv-1",
    businessId: "biz-1",
    organizationId: null,
    clientId: "cli-1",
    invoiceNumber: "INV-00001-2026",
    status: "SENT",
    currency: "GBP",
    grandTotalPence: BigInt(10_000),
    paidAt: null,
    dueAt: PAST_DUE,
    payments: [] as SeedPayment[],
    lineItems: [],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

/**
 * Wire dbMock to behave like a real invoice: stateful status/paidAt and a
 * payment list that gains the row created mid-transaction, so the recalculation
 * sees what a real re-query would see.
 */
function setupInvoiceDb(
  opts: {
    status?: string;
    currency?: string;
    grand?: number;
    seed?: SeedPayment[];
    paidAt?: Date | null;
  } = {},
) {
  const state = { status: opts.status ?? "SENT", paidAt: opts.paidAt ?? null };
  const payments: SeedPayment[] = [...(opts.seed ?? [])];

  dbMock.invoicePayment.findFirst.mockResolvedValue(null); // no duplicate PI
  dbMock.invoice.findFirst.mockImplementation(() =>
    Promise.resolve(
      baseInvoice({
        status: state.status,
        paidAt: state.paidAt,
        currency: opts.currency ?? "GBP",
        grandTotalPence: BigInt(opts.grand ?? 10_000),
        payments,
      }),
    ),
  );
  dbMock.invoicePayment.create.mockImplementation(({ data }: { data: { amountPence: bigint } }) => {
    payments.push({ amountPence: data.amountPence, status: "CLEARED" });
    return Promise.resolve({ id: "pay-new" });
  });
  dbMock.invoice.update.mockImplementation(({ data }: { data: Record<string, unknown> }) => {
    if (typeof data.status === "string") state.status = data.status;
    if ("paidAt" in data) state.paidAt = data.paidAt as Date | null;
    return Promise.resolve(baseInvoice({ status: state.status, paidAt: state.paidAt, payments }));
  });

  return { state, payments };
}

function pay(params: Partial<Parameters<typeof recordStripePayment>[0]> = {}) {
  return recordStripePayment({
    businessId: "biz-1",
    invoiceId: "inv-1",
    amountPence: 10_000,
    stripePaymentIntentId: `pi_${Math.random().toString(36).slice(2)}`,
    paymentRef: "stripe-cs_test",
    recordedById: "user-1",
    ...params,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  dbMock.$transaction.mockImplementation((fn: (tx: typeof dbMock) => Promise<unknown>) => fn(dbMock));
  dbMock.invoicePayment.findMany.mockResolvedValue([]);
  dbMock.business.findFirst.mockResolvedValue({ ownerId: "user-1" });
  dbMock.processedWebhookEvent.__reset();
});

describe("PAY-01: terminal invoice states survive payment events", () => {
  it("records the money on a VOID invoice but never un-voids it", async () => {
    const db = setupInvoiceDb({ status: "VOID" });

    const result = await pay({ amountPence: 10_000 });

    expect(result.success).toBe(true);
    expect(result.status).toBe("VOID");
    expect(result.previousStatus).toBe("VOID");
    expect(dbMock.invoicePayment.create).toHaveBeenCalled(); // money is real
    expect(dbMock.invoice.update).not.toHaveBeenCalled(); // status untouched
    expect(cancelRemindersForInvoice).not.toHaveBeenCalled();
    expect(dispatchWebhookEvent).not.toHaveBeenCalled();
    expect(db.state.status).toBe("VOID");
  });

  it("records the money on a DRAFT invoice but never activates it", async () => {
    setupInvoiceDb({ status: "DRAFT" });

    const result = await pay({ amountPence: 10_000 });

    expect(result.success).toBe(true);
    expect(result.status).toBe("DRAFT");
    expect(dbMock.invoice.update).not.toHaveBeenCalled();
  });

  it("keeps OVERDUE when a webhook records only a partial payment", async () => {
    const db = setupInvoiceDb({ status: "OVERDUE" }); // dueAt is in the past

    const result = await pay({ amountPence: 4_000 });

    expect(result.success).toBe(true);
    expect(result.status).toBe("OVERDUE"); // never PARTIAL for a past-due invoice
    expect(db.state.status).toBe("OVERDUE");
    expect(cancelRemindersForInvoice).not.toHaveBeenCalled();
    expect(dispatchWebhookEvent).not.toHaveBeenCalled();
  });
});

describe("PAY-02: server-side amount verification", () => {
  it("rejects a non-positive amount", async () => {
    setupInvoiceDb();

    const result = await pay({ amountPence: 0 });

    expect(result.success).toBe(false);
    expect(result.reason).toBe("Invalid payment amount");
    expect(dbMock.invoicePayment.create).not.toHaveBeenCalled();
  });

  it("rejects a fractional (non-integer pence) amount", async () => {
    setupInvoiceDb();

    const result = await pay({ amountPence: 100.5 });

    expect(result.success).toBe(false);
    expect(result.reason).toBe("Invalid payment amount");
    expect(dbMock.invoicePayment.create).not.toHaveBeenCalled();
  });

  it("records an overpayment but flags the excess in the ledger notes", async () => {
    setupInvoiceDb({ grand: 1_000, seed: [{ amountPence: BigInt(900) }] }); // £10 total, £9 paid

    const result = await pay({ amountPence: 500 }); // £5 arrives, £1 outstanding

    expect(result.success).toBe(true);
    const notes = (dbMock.invoicePayment.create.mock.calls[0][0] as { data: { notes: string } }).data.notes;
    expect(notes).toContain("Overpaid by £4.00");
    expect(notes).toContain("outstanding £1.00");
  });
});

describe("PAY-04: server-side currency verification", () => {
  it("rejects a payment denominated in the wrong currency", async () => {
    setupInvoiceDb({ currency: "GBP" });

    const result = await pay({ currency: "USD" });

    expect(result.success).toBe(false);
    expect(result.reason).toContain("Currency mismatch");
    expect(dbMock.invoicePayment.create).not.toHaveBeenCalled();
  });

  it("accepts a matching currency regardless of case", async () => {
    setupInvoiceDb({ currency: "GBP" });

    const result = await pay({ currency: "gbp" });

    expect(result.success).toBe(true);
    expect(result.status).toBe("PAID");
  });

  it("treats a missing currency as unchecked (legacy events)", async () => {
    setupInvoiceDb({ currency: "GBP" });

    const result = await pay({ currency: undefined });

    expect(result.success).toBe(true);
  });
});

describe("PAY-05: Stripe payments run the post-payment workflow", () => {
  it("cancels reminders and dispatches invoice.paid on the SENT -> PAID transition", async () => {
    setupInvoiceDb({ status: "SENT" });

    const result = await pay({ amountPence: 10_000 });

    expect(result.status).toBe("PAID");
    expect(result.previousStatus).toBe("SENT");
    expect(cancelRemindersForInvoice).toHaveBeenCalledWith("inv-1");
    expect(dispatchWebhookEvent).toHaveBeenCalledWith("biz-1", "invoice.paid", "inv-1");
  });

  it("does not fire side effects for a partial payment", async () => {
    setupInvoiceDb({ status: "SENT" });

    const result = await pay({ amountPence: 4_000 });

    expect(result.status).toBe("OVERDUE"); // fixture dueAt is in the past
    expect(cancelRemindersForInvoice).not.toHaveBeenCalled();
    expect(dispatchWebhookEvent).not.toHaveBeenCalled();
  });

  it("does not fire side effects when the invoice was already PAID", async () => {
    setupInvoiceDb({ status: "PAID", seed: [{ amountPence: BigInt(10_000) }] });

    const result = await pay({ amountPence: 1_000 });

    expect(result.status).toBe("PAID");
    expect(result.previousStatus).toBe("PAID");
    expect(cancelRemindersForInvoice).not.toHaveBeenCalled();
    expect(dispatchWebhookEvent).not.toHaveBeenCalled();
  });
});

describe("PAY-03: refund recording validates its input", () => {
  it("rejects a zero refund amount", async () => {
    const result = await recordStripeRefund({
      paymentIntentId: "pi_x",
      chargeId: "ch_x",
      amountRefunded: 0,
    });

    expect(result.success).toBe(false);
    expect(result.reason).toBe("Invalid refund amount");
    expect(dbMock.invoicePayment.create).not.toHaveBeenCalled();
  });

  it("rejects a fractional refund amount", async () => {
    const result = await recordStripeRefund({
      paymentIntentId: "pi_x",
      chargeId: "ch_x",
      amountRefunded: 10.5,
    });

    expect(result.success).toBe(false);
    expect(dbMock.invoicePayment.create).not.toHaveBeenCalled();
  });
});

describe("PAY-07: dispute events leave a durable audit trail", () => {
  const paymentRow = (notes: string) => ({
    id: "pay-1",
    invoiceId: "inv-1",
    businessId: "biz-1",
    stripePaymentIntentId: "pi_dispute",
    notes,
  });

  const disputeEvent = (eventId: string, type: string) =>
    ({
      id: eventId,
      type,
      data: {
        object: {
          payment_intent: "pi_dispute",
          amount: 5_000,
          reason: "fraudulent",
          status: "needs_response",
        },
      },
    }) as never;

  it("annotates the payment row when a dispute opens", async () => {
    dbMock.invoicePayment.findFirst.mockResolvedValue(paymentRow("Original notes"));

    const result = await handleStripeWebhook(disputeEvent("evt_dispute_open", "charge.dispute.created"));

    expect(result.handled).toBe(true);
    expect(dbMock.invoicePayment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "pay-1" },
        data: expect.objectContaining({ notes: expect.stringContaining("Dispute opened:") }),
      }),
    );
  });

  it("does not duplicate the marker on a replay of the same dispute state", async () => {
    dbMock.invoicePayment.findFirst.mockResolvedValue(
      paymentRow("Original notes | Dispute opened: fraudulent (£50.00) | Dispute closed: lost"),
    );

    const result = await handleStripeWebhook(disputeEvent("evt_dispute_open2", "charge.dispute.created"));

    expect(result.handled).toBe(true);
    expect(dbMock.invoicePayment.update).not.toHaveBeenCalled();
  });

  it("records the outcome when a dispute closes", async () => {
    dbMock.invoicePayment.findFirst.mockResolvedValue(
      paymentRow("Original notes | Dispute opened: fraudulent"),
    );

    const result = await handleStripeWebhook(disputeEvent("evt_dispute_close", "charge.dispute.closed"));

    expect(result.handled).toBe(true);
    expect(dbMock.invoicePayment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ notes: expect.stringContaining("Dispute closed:") }),
      }),
    );
  });

  it("stays silent when the dispute references a payment outside the ledger", async () => {
    dbMock.invoicePayment.findFirst.mockResolvedValue(null);

    const result = await handleStripeWebhook(disputeEvent("evt_dispute_orphan", "charge.dispute.created"));

    expect(result.handled).toBe(true);
    expect(dbMock.invoicePayment.update).not.toHaveBeenCalled();
    expect(dbMock.invoicePayment.create).not.toHaveBeenCalled();
  });
});

describe("PAY-06: bounce/clear refuses allocation and refund rows", () => {
  const invFixture = () =>
    baseInvoice({ grandTotalPence: BigInt(5_000), status: "SENT" });

  function primePayment(payment: Record<string, unknown>) {
    dbMock.invoicePayment.findFirst.mockResolvedValue(payment);
    dbMock.invoice.findFirst.mockResolvedValue(invFixture());
    dbMock.invoice.findMany.mockResolvedValue([]);
    dbMock.invoicePayment.findMany.mockResolvedValue([]);
    dbMock.invoice.update.mockResolvedValue(invFixture());
    dbMock.invoicePayment.update.mockResolvedValue({});
  }

  it("refuses to bounce a credit-note allocation (409)", async () => {
    primePayment({ id: "p1", invoiceId: "inv-1", method: "credit-note", status: null });

    await expect(bouncePayment("biz-1", "inv-1", "p1", "user-1", "x")).rejects.toMatchObject({
      status: 409,
    });
    expect(dbMock.invoicePayment.update).not.toHaveBeenCalled();
  });

  it("refuses to bounce a refund row (409)", async () => {
    primePayment({ id: "p1", invoiceId: "inv-1", method: "refund", status: null });

    await expect(bouncePayment("biz-1", "inv-1", "p1", "user-1")).rejects.toMatchObject({
      status: 409,
    });
    expect(dbMock.invoicePayment.update).not.toHaveBeenCalled();
  });

  it("refuses to clear a credit-note allocation (409)", async () => {
    primePayment({ id: "p1", invoiceId: "inv-1", method: "credit-note", status: null });

    await expect(clearPayment("biz-1", "inv-1", "p1", "user-1")).rejects.toMatchObject({
      status: 409,
    });
    expect(dbMock.invoicePayment.update).not.toHaveBeenCalled();
  });

  it("refuses to clear a refund row (409)", async () => {
    primePayment({ id: "p1", invoiceId: "inv-1", method: "refund", status: null });

    await expect(clearPayment("biz-1", "inv-1", "p1", "user-1")).rejects.toMatchObject({
      status: 409,
    });
    expect(dbMock.invoicePayment.update).not.toHaveBeenCalled();
  });

  it("still bounces a normal money-in payment", async () => {
    primePayment({ id: "p1", invoiceId: "inv-1", method: "card", status: null });

    const result = await bouncePayment("biz-1", "inv-1", "p1", "user-1", "chargeback");

    expect(result.status).toBe("SENT");
    expect(dbMock.invoicePayment.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: "p1" },
        data: expect.objectContaining({ status: "BOUNCED" }),
      }),
    );
  });
});
