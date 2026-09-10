import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { recordInvoicePayment, deleteInvoicePayment } from "@/server/invoices";
import { invoicePaymentSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/invoices/[id]/payments — record a payment (PARTIAL → PAID)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;

    const bucketKey = `payment:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = invoicePaymentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid payment", 400, parsed.error.flatten().fieldErrors);
    }

    const invoice = await recordInvoicePayment(businessId, id, session.user.id, parsed.data);
    const lastPayment = invoice.payments[invoice.payments.length - 1];
    await writeAudit({
      action: "invoice.payment.recorded",
      userId: session.user.id,
      businessId,
      invoiceId: invoice.id,
      metadata: {
        invoiceNumber: invoice.invoiceNumber,
        amountPence: parsed.data.amountPence,
        status: invoice.status,
        paymentRef: lastPayment?.paymentRef ?? null,
      },
      ip: getClientIp(req),
    });
    return jsonOk({ invoice });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/invoices/[id]/payments — remove a mis-recorded payment
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;

    const bucketKey = `payment-del:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const paymentId = (body?.paymentId ?? "") as string;
    if (!paymentId) return jsonError("paymentId is required", 400);

    const invoice = await deleteInvoicePayment(businessId, id, paymentId, session.user.id);
    await writeAudit({
      action: "invoice.payment.deleted",
      userId: session.user.id,
      businessId,
      invoiceId: invoice.id,
      metadata: { invoiceNumber: invoice.invoiceNumber, status: invoice.status },
      ip: getClientIp(req),
    });
    return jsonOk({ invoice });
  } catch (e) {
    return handleApiError(e);
  }
}