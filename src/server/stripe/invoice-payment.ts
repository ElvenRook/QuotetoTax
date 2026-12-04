import "server-only";

import { ApiError } from "@/server/errors";
import { getStripeClient } from "@/server/stripe";
import { createCheckoutSession, type CheckoutSessionResult } from "@/server/stripe/checkout";
import { sumPayments } from "@/server/invoices-helpers";

/**
 * Shared invoice-payment start path.
 *
 * The client portal and the public share page must never drift: both compute
 * what is owed the same way, apply the same status guards, and create the same
 * Stripe Checkout Session. Only the caller's authentication and return URLs
 * differ, so everything money-related lives here.
 */

export const PAYABLE_INVOICE_STATUSES = ["SENT", "OVERDUE", "PARTIAL"] as const;

export interface InvoicePaymentRow {
  amountPence: bigint | number;
  status?: string | null;
}

export interface InvoiceForPayment {
  id: string;
  invoiceNumber: string;
  currency: string;
  status: string;
  grandTotalPence: bigint | number | null;
  payments: InvoicePaymentRow[];
}

/** Sum of payments that actually settled — bounced rows never reduce the balance. */
export const sumSettledPayments = sumPayments;

export function invoiceOutstandingPence(invoice: InvoiceForPayment): number {
  return Math.max(Number(invoice.grandTotalPence ?? 0) - sumSettledPayments(invoice.payments), 0);
}

/** Throws a 400 when the invoice is not in a payable state or has no balance. */
export function assertInvoicePayable(invoice: InvoiceForPayment): number {
  if (!(PAYABLE_INVOICE_STATUSES as readonly string[]).includes(invoice.status)) {
    throw new ApiError("This invoice cannot be paid", 400);
  }
  const outstanding = invoiceOutstandingPence(invoice);
  if (outstanding <= 0) throw new ApiError("This invoice is already fully paid", 400);
  return outstanding;
}

export interface StartInvoicePaymentParams {
  businessId: string;
  clientId: string;
  clientEmail: string;
  clientName?: string;
  invoice: InvoiceForPayment;
  successUrl: string;
  cancelUrl: string;
  /** Card is the only method the public page offers; the portal may also pass
   *  `bacs_debit`. Bank transfer is not a Stripe session and stays caller-side. */
  paymentMethod?: "card" | "bacs_debit";
  /** Optional partial amount. Always clamped to the live outstanding balance
   *  server-side, so a caller can never over-pay. */
  amountPence?: number;
}

export interface StartedInvoicePayment extends CheckoutSessionResult {
  amountPence: number;
}

/**
 * Create a card Checkout Session for the full outstanding balance.
 *
 * The amount is always derived from the invoice server-side — a caller can
 * never pass an arbitrary charge amount. The idempotency key is deterministic
 * per invoice + amount, so a double-click or a retried request returns the
 * same session instead of opening a second payment path.
 */
export async function startInvoicePayment(
  params: StartInvoicePaymentParams,
): Promise<StartedInvoicePayment> {
  const {
    businessId,
    clientId,
    clientEmail,
    clientName,
    invoice,
    successUrl,
    cancelUrl,
    paymentMethod = "card",
  } = params;

  const outstandingPence = assertInvoicePayable(invoice);
  const amountPence = params.amountPence ?? outstandingPence;
  if (!Number.isInteger(amountPence) || amountPence <= 0) {
    throw new ApiError("Enter a valid payment amount", 400);
  }
  if (amountPence > outstandingPence) {
    throw new ApiError("Payment amount exceeds outstanding balance", 400);
  }

  const stripe = await getStripeClient(businessId);
  if (!stripe) {
    throw new ApiError("Online card payments are not available for this business.", 400);
  }

  const result = await createCheckoutSession({
    businessId,
    clientId,
    invoiceId: invoice.id,
    invoiceNumber: invoice.invoiceNumber,
    amountPence,
    currency: invoice.currency,
    paymentMethod,
    clientEmail,
    clientName,
    successUrl,
    cancelUrl,
    isPartialPayment: amountPence < outstandingPence,
    idempotencyKey: `invoice_pay_${invoice.id}_${amountPence}_${paymentMethod}`,
  });

  return { ...result, amountPence };
}
