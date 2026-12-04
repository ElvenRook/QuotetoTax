import { NextRequest } from "next/server";
import { z } from "zod";
import { db } from "@/server/db";
import { getShareLink } from "@/server/shares-core";
import { env } from "@/lib/env";
import { shareInvoiceReturnUrls } from "@/lib/share-urls";
import { getClientIp, rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonError, jsonOk, readJson } from "@/server/api-utils";
import { assertInvoicePayable, startInvoicePayment } from "@/server/stripe/invoice-payment";

const paySchema = z.object({
  // v1: card only on the public page. Direct Debit mandates are deliberately
  // not offered to unauthenticated payers.
  paymentMethod: z.literal("card").default("card"),
});

/**
 * POST /api/share/[token]/pay — start a card payment from the public share
 * page. The token is the capability; the amount always comes from the invoice
 * server-side, never from the request body. `?paid=1` on the return URL is
 * cosmetic — the Stripe webhook is the only proof of payment.
 */
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ token: string }> },
) {
  try {
    const limited = rateLimitHeaders(`mut:share-pay:${getClientIp(req) ?? "anon"}`, {
      limit: 20,
      windowMs: 60_000,
    });
    if (limited) return limited;

    const { token } = await params;
    const link = await getShareLink(token);

    if (link.documentType !== "INVOICE" || !link.invoiceId) {
      return jsonError("This link cannot be paid", 404);
    }

    const body = await readJson(req).catch(() => ({}));
    const parsed = paySchema.safeParse(body ?? {});
    if (!parsed.success) {
      return jsonError("Invalid payment request", 400, parsed.error.flatten().fieldErrors);
    }

    const invoice = await db.invoice.findFirst({
      where: { id: link.invoiceId, businessId: link.businessId },
      select: {
        id: true,
        invoiceNumber: true,
        currency: true,
        status: true,
        grandTotalPence: true,
        clientId: true,
        billToEmail: true,
        payments: { select: { amountPence: true, status: true } },
        client: { select: { email: true, name: true } },
      },
    });
    if (!invoice) return jsonError("Invoice not found", 404);

    // Throws 400 for drafts/voids/paid invoices with a clear message.
    try {
      assertInvoicePayable(invoice);
    } catch (e) {
      return handleApiError(e);
    }

    if (!invoice.clientId) {
      return jsonError("This invoice is not linked to a client, so card payment is unavailable.", 400);
    }

    const { successUrl, cancelUrl } = shareInvoiceReturnUrls(env.appUrl, token);

    const result = await startInvoicePayment({
      businessId: link.businessId,
      clientId: invoice.clientId,
      clientEmail: invoice.billToEmail?.trim() || invoice.client?.email?.trim() || "",
      clientName: invoice.client?.name ?? undefined,
      invoice,
      successUrl,
      cancelUrl,
    });

    return jsonOk({
      url: result.url,
      sessionId: result.sessionId,
      amountPence: result.amountPence,
      invoiceNumber: invoice.invoiceNumber,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
