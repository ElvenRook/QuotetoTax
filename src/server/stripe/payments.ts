import { db } from "@/server/db";
import { log } from "@/lib/log";
import { computePaymentStatus, sumPayments } from "@/server/invoices-helpers";
import { cancelRemindersForInvoice } from "@/server/reminders";
import { dispatchWebhookEvent } from "@/server/webhooks";

function pounds(pence: number): string {
  return `£${(pence / 100).toFixed(2)}`;
}

export async function recordStripePayment(params: {
  businessId: string;
  invoiceId: string;
  amountPence: number;
  currency?: string;
  stripeSessionId?: string;
  stripePaymentIntentId: string;
  paymentRef: string;
  recordedById?: string;
  organizationId?: string;
}): Promise<{
  success: boolean;
  paymentId?: string;
  reason?: string;
  status?: string;
  previousStatus?: string;
}> {
  const {
    businessId,
    invoiceId,
    amountPence,
    currency,
    stripeSessionId,
    stripePaymentIntentId,
    paymentRef,
    recordedById,
    organizationId,
  } = params;

  // Use a transaction so the dedup check + insert + status recalculation
  // are atomic - prevents double-crediting from concurrent webhooks.
  const result = await db.$transaction(
    async (tx): Promise<{
      success: boolean;
      paymentId?: string;
      reason?: string;
      status?: string;
      previousStatus?: string;
    }> => {
    const existing = await tx.invoicePayment.findFirst({
      where: { stripePaymentIntentId },
    });

    if (existing) {
      return { success: false, paymentId: existing.id, reason: "Payment already recorded" } as const;
    }

    const invoice = await tx.invoice.findFirst({
      where: { id: invoiceId, businessId },
      include: { payments: true },
    });

    if (!invoice) {
      return { success: false, reason: "Invoice not found" } as const;
    }

    // PAY-02: server-side amount verification (mirrors recordInvoicePayment).
    // Stripe reports what was actually charged; a non-positive amount is never
    // a valid payment and must not reach the ledger.
    if (!Number.isInteger(amountPence) || amountPence <= 0) {
      log("warn", "stripe.payment_invalid_amount", { businessId, invoiceId, amountPence });
      return { success: false, reason: "Invalid payment amount" } as const;
    }

    // PAY-04: server-side currency verification - a mis-denominated credit
    // would reinterpret the amount in the wrong currency (fail closed).
    const invoiceCurrency = (invoice.currency || "GBP").toLowerCase();
    if (currency && currency.toLowerCase() !== invoiceCurrency) {
      log("warn", "stripe.payment_currency_mismatch", {
        businessId,
        invoiceId,
        paymentCurrency: currency.toLowerCase(),
        invoiceCurrency,
      });
      return {
        success: false,
        reason: `Currency mismatch (payment ${currency.toLowerCase()}, invoice ${invoiceCurrency})`,
      } as const;
    }

    // For webhook-initiated payments without a recordedById, use the business owner
    let recorderId = recordedById;
    if (!recorderId) {
      const business = await tx.business.findFirst({
        where: { id: businessId },
        select: { ownerId: true },
      });
      recorderId = business?.ownerId;
    }

    if (!recorderId) {
      return { success: false, reason: "No valid recorder user found" } as const;
    }

    // PAY-02: duplicate-payment / overpayment detection. The checkout route
    // caps the amount at session-creation time, but the outstanding balance can
    // shrink before the webhook lands (second session, concurrent manual
    // payment). Record the real money, but make the excess explicit.
    const grand = Number(invoice.grandTotalPence ?? 0);
    const paidBefore = sumPayments(invoice.payments);
    const outstanding = Math.max(grand - paidBefore, 0);

    let notes = `Stripe payment - ${stripePaymentIntentId} (${new Date().toISOString()})`;
    if (amountPence > outstanding) {
      notes += ` | Overpaid by ${pounds(amountPence - outstanding)} (outstanding ${pounds(outstanding)} at recording)`;
      log("warn", "stripe.payment_overpaid", {
        businessId,
        invoiceId,
        stripePaymentIntentId,
        amountPence,
        outstandingPence: outstanding,
      });
    }

    if (invoice.status === "VOID" || invoice.status === "DRAFT") {
      // PAY-01: money already moved - record it, but the terminal invoice
      // state must survive (recalculateInvoiceStatus will not transition it).
      log("warn", "stripe.payment_on_non_payable_invoice", {
        businessId,
        invoiceId,
        status: invoice.status,
        amountPence,
      });
    }

    await tx.invoicePayment.create({
      data: {
        businessId,
        organizationId: invoice.organizationId ?? organizationId ?? null,
        invoiceId,
        amountPence: BigInt(amountPence),
        method: "stripe",
        paymentRef,
        notes,
        recordedById: recorderId,
        stripeSessionId: stripeSessionId ?? null,
        stripePaymentIntentId,
      },
    });

    const previousStatus = invoice.status;
    const { status } = await recalculateInvoiceStatus(tx, invoiceId, invoice.businessId);

    return { success: true, status, previousStatus } as const;
  });

  // PAY-05: Stripe-recorded payments now run the same post-payment workflow
  // as manually recorded ones (reminder cancellation + invoice.paid event).
  // Fire-and-forget: never fail the webhook delivery over side effects.
  if (result.success && result.status === "PAID" && result.previousStatus !== "PAID") {
    cancelRemindersForInvoice(invoiceId).catch((e) =>
      log("warn", "fire_and_forget.cancel_reminders_failed", {
        invoiceId,
        error: e instanceof Error ? e.message : String(e),
      }),
    );
    dispatchWebhookEvent(businessId, "invoice.paid", invoiceId).catch(() => {});
  }

  return result;
}

export async function recordStripeRefund(params: {
  paymentIntentId: string;
  chargeId: string;
  /** Cumulative refunded amount on the charge, in pence (Stripe's `amount_refunded`). */
  amountRefunded: number;
}): Promise<{
  success: boolean;
  paymentId?: string;
  reason?: string;
  refundedPence?: number;
  status?: string;
}> {
  const { paymentIntentId, chargeId, amountRefunded } = params;

  if (!Number.isInteger(amountRefunded) || amountRefunded <= 0) {
    return { success: false, reason: "Invalid refund amount" };
  }

  // PAY-03: refunds adjust the ledger. The refund is recorded as a negative
  // payment (same mechanism as credit-note allocations) so paid totals and
  // invoice status follow the money back out. The row is keyed by payment
  // intent and set to Stripe's cumulative `amount_refunded`, so re-deliveries
  // and partial-then-full refunds converge instead of double-applying.
  return db.$transaction(async (tx) => {
    const payment = await tx.invoicePayment.findFirst({
      where: { stripePaymentIntentId: paymentIntentId },
    });
    if (!payment) {
      return { success: false, reason: `No payment found for PI ${paymentIntentId}` } as const;
    }

    const invoice = await tx.invoice.findFirst({
      where: { id: payment.invoiceId, businessId: payment.businessId },
    });
    if (!invoice) {
      return { success: false, reason: "Invoice not found" } as const;
    }

    const targetPence = -amountRefunded;
    const iso = new Date().toISOString();

    const existingRefund = await tx.invoicePayment.findFirst({
      where: {
        invoiceId: payment.invoiceId,
        method: "refund",
        reference: paymentIntentId,
      },
    });

    if (existingRefund) {
      if (Number(existingRefund.amountPence) !== targetPence) {
        await tx.invoicePayment.update({
          where: { id: existingRefund.id },
          data: { amountPence: BigInt(targetPence), notes: `Stripe refund ${chargeId} (${iso})` },
        });
      }
    } else {
      await tx.invoicePayment.create({
        data: {
          invoiceId: payment.invoiceId,
          businessId: payment.businessId,
          organizationId: invoice.organizationId ?? null,
          amountPence: BigInt(targetPence),
          method: "refund",
          reference: paymentIntentId,
          notes: `Stripe refund ${chargeId} (${iso})`,
          receivedAt: new Date(),
          recordedById: payment.recordedById,
        },
      });
    }

    // Human-readable trail on the original payment (marker-guarded).
    const marker = "Refunded:";
    if (!payment.notes?.includes(marker)) {
      await tx.invoicePayment.update({
        where: { id: payment.id },
        data: {
          notes: `${payment.notes ?? ""} | Refunded: ${pounds(amountRefunded)} (${iso})`,
        },
      });
    }

    const { status } = await recalculateInvoiceStatus(tx, payment.invoiceId, payment.businessId);
    return { success: true, paymentId: payment.id, refundedPence: amountRefunded, status } as const;
  });
}

type Tx = Parameters<Parameters<typeof db.$transaction>[0]>[0];

async function recalculateInvoiceStatus(
  tx: Tx,
  invoiceId: string,
  businessId: string,
): Promise<{ status: string; changed: boolean }> {
  const inv = await tx.invoice.findFirst({
    where: { id: invoiceId, businessId },
    include: { payments: true },
  });

  if (!inv) return { status: "UNKNOWN", changed: false };

  // PAY-01: terminal states are operator decisions - a late or duplicate
  // payment event must never un-void (or resurrect) an invoice. The manual
  // recording path rejects these states outright (409); the webhook path can
  // not reject the money, so it records it and leaves the status untouched.
  if (inv.status === "VOID" || inv.status === "DRAFT") {
    return { status: inv.status, changed: false };
  }

  const grand = Number(inv.grandTotalPence ?? 0);
  const paid = sumPayments(inv.payments);

  // Same helper as the manual path: preserves OVERDUE on partial payment and
  // clears paidAt when a refund drops the invoice back below fully-paid.
  const { status, paidAt } = computePaymentStatus(grand, paid, inv.paidAt, inv.dueAt);

  if (status !== inv.status || (paidAt?.getTime() ?? null) !== (inv.paidAt?.getTime() ?? null)) {
    await tx.invoice.update({
      where: { id: invoiceId, businessId },
      data: {
        status: status as never,
        paidAt,
      },
    });
    return { status, changed: true };
  }

  return { status, changed: false };
}
