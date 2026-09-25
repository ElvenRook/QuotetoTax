import { NextRequest } from "next/server";
import { handleApiError, jsonError, jsonOk, readJson } from "@/server/api-utils";
import { rateLimitHeaders, getClientIp } from "@/server/rate-limit";
import { requirePortalSession } from "@/server/portal-auth";
import { createCheckoutSession } from "@/server/stripe/checkout";
import { getBankTransferDetails } from "@/server/stripe/bank-details";
import { getStripeClient } from "@/server/stripe";
import { db } from "@/server/db";
import { env } from "@/lib/env";
import { portalInvoiceReturnUrls } from "@/lib/portal-urls";
import { z } from "zod";

const paySchema = z.object({
  paymentMethod: z.enum(["card", "bacs_debit", "bank_transfer"]),
  amountPence: z.number().int().positive().optional(),
});

function sumPayments(payments: { amountPence: bigint | number; status?: string | null }[]): number {
  return payments
    .filter((p) => p.status !== "BOUNCED")
    .reduce((acc, p) => acc + Number(p.amountPence), 0);
}

/**
 * POST /api/invoices/[id]/pay
 * Creates a Stripe Checkout Session or returns bank transfer details.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const ctx = await requirePortalSession(req);
    if (!ctx) return jsonError("Not authenticated", 401);

    const _rl = rateLimitHeaders(`mut:post:${getClientIp(req) ?? ctx.clientId}`, { limit: 20, windowMs: 60_000 });
    if (_rl) return _rl;

    const { id: invoiceId } = await params;

    const body = await readJson(req);
    const parsed = paySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid payment request", 400, parsed.error.flatten().fieldErrors);
    }

    const { paymentMethod, amountPence } = parsed.data;

    const invoice = await db.invoice.findFirst({
      where: { id: invoiceId, businessId: ctx.businessId, clientId: ctx.clientId },
      include: { payments: true },
    });

    if (!invoice) {
      return jsonError("Invoice not found", 404);
    }

    if (invoice.status !== "SENT" && invoice.status !== "OVERDUE" && invoice.status !== "PARTIAL") {
      return jsonError("This invoice cannot be paid", 400, {
        status: `Invoice is ${invoice.status.toLowerCase()}`,
      });
    }

    const grandTotal = invoice.grandTotalPence !== null ? Number(invoice.grandTotalPence) : 0;
    const paidPence = sumPayments(invoice.payments);
    const outstandingPence = Math.max(grandTotal - paidPence, 0);

    if (outstandingPence <= 0) {
      return jsonError("This invoice is already fully paid", 400);
    }

    const paymentAmount = amountPence ?? outstandingPence;

    if (paymentAmount > outstandingPence) {
      return jsonError("Payment amount exceeds outstanding balance", 400, {
        maxPence: outstandingPence,
      });
    }

    const client = await db.client.findFirst({
      where: { id: ctx.clientId, businessId: ctx.businessId },
    });

    if (!client) {
      return jsonError("Client not found", 404);
    }

    if (paymentMethod === "bank_transfer") {
      const bankDetails = await getBankTransferDetails(ctx.businessId, invoice.invoiceNumber);
      if (!bankDetails) {
        return jsonError("Bank details not configured for this business", 400);
      }
      return jsonOk({
        type: "bank_transfer",
        bankDetails,
        invoiceNumber: invoice.invoiceNumber,
        amountPence: paymentAmount,
      });
    }

    const stripe = await getStripeClient(ctx.businessId);
    if (!stripe) {
      return jsonError("Online payments are not configured for this business", 400);
    }

    // BS-04: return URLs always from the canonical APP_URL — the Origin
    // header is client-controlled for non-browser callers and must not aim
    // the post-payment redirect at a hostile host.
    const { successUrl, cancelUrl } = portalInvoiceReturnUrls(env.appUrl, invoiceId);

    const result = await createCheckoutSession({
      businessId: ctx.businessId,
      clientId: ctx.clientId,
      invoiceId,
      invoiceNumber: invoice.invoiceNumber,
      amountPence: paymentAmount,
      currency: invoice.currency,
      paymentMethod,
      clientEmail: client.email ?? "",
      clientName: client.name ?? undefined,
      successUrl,
      cancelUrl,
      isPartialPayment: paymentAmount < outstandingPence,
    });

    return jsonOk({
      type: "checkout_session",
      sessionId: result.sessionId,
      url: result.url,
      expiresAt: result.expiresAt,
      amountPence: paymentAmount,
      invoiceNumber: invoice.invoiceNumber,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
