/**
 * Invoice payment lifecycle: record, delete, bounce, and clear.
 *
 * Depends on `invoices-helpers` for pure types/serializers and on the main
 * app DB layer for transactions.  The main `invoices.ts` re-exports
 * everything from here so existing consumers don't need to change imports.
 */

import "server-only";

import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { renderPaymentRef } from "@/lib/calc/numbering";
import { log } from "@/lib/log";
import { cancelRemindersForInvoice } from "@/server/reminders";
import { sendPaymentReceipt } from "@/server/email";
import {
  computePaymentStatus,
  sumPayments,
  INVOICE_INCLUDE,
  serializeInvoice,
} from "@/server/invoices-helpers";
import { dispatchWebhookEvent } from "@/server/webhooks";

// ----------------------------------------------------------------------------
// Record payment
// ----------------------------------------------------------------------------

export async function recordInvoicePayment(
  businessId: string,
  invoiceId: string,
  ownerId: string,
  input: {
    amountPence: number;
    method?: string | null;
    reference?: string | null;
    notes?: string | null;
    receivedAt?: string;
    chequeNumber?: string | null;
    chequeDate?: string | null;
  },
) {
  const result = await db.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, businessId }, include: { payments: true } });
    if (!inv) throw new ApiError("Invoice not found", 404);
    if (inv.type === "CREDIT_NOTE") throw new ApiError("Payments cannot be recorded against a credit note.", 409);
    if (inv.status === "VOID" || inv.status === "DRAFT") {
      throw new ApiError("Payments can only be recorded against a sent invoice.", 409);
    }
    if (inv.status === "PAID") throw new ApiError("This invoice is already fully paid.", 409);
    if (input.amountPence <= 0) throw new ApiError("Payment amount must be greater than zero.", 400);

    // Guard against overpayment
    const grand = Number(inv.grandTotalPence ?? 0);
    const existingPaid = sumPayments(inv.payments);
    const outstanding = grand - existingPaid;
    if (input.amountPence > outstanding) {
      throw new ApiError(
        `Payment of ${(input.amountPence / 100).toFixed(2)} exceeds outstanding balance of ${(outstanding / 100).toFixed(2)}.`,
        400,
      );
    }

    // Detect likely duplicate: same amount + same reference recorded within the last 5 seconds
    const fiveSecondsAgo = new Date(Date.now() - 5000);
    const recentDuplicate = inv.payments.find(
      (p) =>
        Number(p.amountPence) === input.amountPence &&
        p.reference === (input.reference?.trim() || null) &&
        p.method === (input.method?.trim() || null) &&
        new Date(p.receivedAt) > fiveSecondsAgo,
    );
    if (recentDuplicate) {
      throw new ApiError("A payment with the same amount and reference was just recorded. Please wait a moment before trying again.", 409);
    }

    const raw = input.receivedAt ?? "";
    const receivedAt = raw.includes("T") ? new Date(raw) : raw ? new Date(`${raw}T00:00:00`) : new Date();
    if (Number.isNaN(receivedAt.getTime())) throw new ApiError("Invalid payment date", 400);

    // Generate unique payment reference: PAY-{SEQ:5}-{YYYY}
    const business = await tx.business.findFirst({ where: { id: businessId }, select: { paymentSeq: true } });
    if (!business) throw new ApiError("Business not found", 404);
    const nextSeq = business.paymentSeq + 1;
    const paymentRef = renderPaymentRef(nextSeq, receivedAt);
    await tx.business.update({ where: { id: businessId }, data: { paymentSeq: nextSeq } });

    await tx.invoicePayment.create({
      data: {
        invoiceId,
        businessId,
        amountPence: BigInt(input.amountPence),
        paymentRef,
        method: input.method?.trim() || null,
        reference: input.reference?.trim() || null,
        notes: input.notes?.trim() || null,
        receivedAt,
        recordedById: ownerId,
        chequeNumber: input.chequeNumber?.trim() || null,
        chequeDate: input.chequeDate ? new Date(input.chequeDate) : null,
      },
    });

    const payments = await tx.invoicePayment.findMany({ where: { invoiceId } });
    const totalPaid = sumPayments(payments);
    const { status, paidAt } = computePaymentStatus(grand, totalPaid, receivedAt, inv.dueAt);

    const updated = await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        status,
        paidAt,
        updatedByUser: { connect: { id: ownerId } },
      },
      include: INVOICE_INCLUDE,
    });
    return { invoice: serializeInvoice(updated), fullyPaid: status === "PAID" };
  });

  // Cancel payment reminders outside the transaction to avoid timeout
  if (result.fullyPaid) {
    await cancelRemindersForInvoice(invoiceId);
    // Fire-and-forget: dispatch webhook event
    dispatchWebhookEvent(businessId, "invoice.paid", invoiceId).catch(() => {});
  }

  // Fire-and-forget payment receipt email to client
  if (result.invoice.client?.email) {
    sendPaymentReceipt(
      businessId,
      {
        invoiceNumber: result.invoice.invoiceNumber,
        grandTotalPence: result.invoice.grandTotalPence,
        client: result.invoice.client,
      },
      {
        amountPence: input.amountPence,
        paymentRef: result.invoice.payments.at(-1)?.paymentRef ?? "",
        method: input.method,
        reference: input.reference,
      },
    ).catch((e) => log("warn", "fire_and_forget.payment_receipt_failed", { error: e instanceof Error ? e.message : String(e) }));
  }

  return result.invoice;
}

// ----------------------------------------------------------------------------
// Delete payment
// ----------------------------------------------------------------------------

export async function deleteInvoicePayment(businessId: string, invoiceId: string, paymentId: string, ownerId: string) {
  return db.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, businessId } });
    if (!inv) throw new ApiError("Invoice not found", 404);
    if (inv.status === "VOID") throw new ApiError("Payments cannot be removed from a voided invoice.", 409);

    const payment = await tx.invoicePayment.findFirst({ where: { id: paymentId, invoiceId } });
    if (!payment) throw new ApiError("Payment not found", 404);

    await tx.invoicePayment.delete({ where: { id: paymentId } });

    const grand = Number(inv.grandTotalPence ?? 0);
    const payments = await tx.invoicePayment.findMany({ where: { invoiceId } });
    const totalPaid = sumPayments(payments);
    const { status, paidAt } = computePaymentStatus(grand, totalPaid, null, inv.dueAt);

    const updated = await tx.invoice.update({
      where: { id: invoiceId },
      data: { status, paidAt, updatedByUser: { connect: { id: ownerId } } },
      include: INVOICE_INCLUDE,
    });
    return serializeInvoice(updated);
  });
}

// ---------------------------------------------------------------------------
// Cheque / card lifecycle: bounce & clear (HMRC-compliant)
// ---------------------------------------------------------------------------

/** Mark a payment as bounced (dishonoured cheque / failed card). */
export async function bouncePayment(
  businessId: string,
  invoiceId: string,
  paymentId: string,
  ownerId: string,
  bounceReason?: string | null,
) {
  return db.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, businessId } });
    if (!inv) throw new ApiError("Invoice not found", 404);
    if (inv.status === "VOID") throw new ApiError("Payments on voided invoices cannot be modified.", 409);

    const payment = await tx.invoicePayment.findFirst({ where: { id: paymentId, invoiceId } });
    if (!payment) throw new ApiError("Payment not found", 404);
    if (payment.method === "credit-note" || payment.method === "refund") {
      // PAY-06: allocation/adjustment rows are not money-in payments. Bouncing
      // one would silently drop its (negative) amount from the paid total.
      throw new ApiError("Credit note allocations and refunds cannot be marked as bounced.", 409);
    }
    if (payment.status === "BOUNCED") throw new ApiError("This payment is already marked as bounced.", 409);

    await tx.invoicePayment.update({
      where: { id: paymentId },
      data: {
        status: "BOUNCED",
        bouncedAt: new Date(),
        bounceReason: bounceReason?.trim() || null,
      },
    });

    const grand = Number(inv.grandTotalPence ?? 0);
    const payments = await tx.invoicePayment.findMany({ where: { invoiceId } });
    const totalPaid = sumPayments(payments);
    const { status, paidAt } = computePaymentStatus(grand, totalPaid, null, inv.dueAt);

    const updated = await tx.invoice.update({
      where: { id: invoiceId },
      data: { status, paidAt, updatedByUser: { connect: { id: ownerId } } },
      include: INVOICE_INCLUDE,
    });
    return serializeInvoice(updated);
  });
}

/** Mark a pending payment as cleared (cheque has cleared / card charge confirmed). */
export async function clearPayment(businessId: string, invoiceId: string, paymentId: string, ownerId: string) {
  return db.$transaction(async (tx) => {
    const inv = await tx.invoice.findFirst({ where: { id: invoiceId, businessId } });
    if (!inv) throw new ApiError("Invoice not found", 404);
    if (inv.status === "VOID") throw new ApiError("Payments on voided invoices cannot be modified.", 409);

    const payment = await tx.invoicePayment.findFirst({ where: { id: paymentId, invoiceId } });
    if (!payment) throw new ApiError("Payment not found", 404);
    if (payment.method === "credit-note" || payment.method === "refund") {
      // PAY-06: allocation/adjustment rows are not money-in payments.
      throw new ApiError("Credit note allocations and refunds cannot be marked as cleared.", 409);
    }
    if (payment.status === "CLEARED") throw new ApiError("This payment is already marked as cleared.", 409);

    await tx.invoicePayment.update({
      where: { id: paymentId },
      data: {
        status: "CLEARED",
        clearedAt: new Date(),
      },
    });

    const grand = Number(inv.grandTotalPence ?? 0);
    const payments = await tx.invoicePayment.findMany({ where: { invoiceId } });
    const totalPaid = sumPayments(payments);
    const { status, paidAt } = computePaymentStatus(grand, totalPaid, null, inv.dueAt);

    const updated = await tx.invoice.update({
      where: { id: invoiceId },
      data: { status, paidAt, updatedByUser: { connect: { id: ownerId } } },
      include: INVOICE_INCLUDE,
    });
    return serializeInvoice(updated);
  });
}
