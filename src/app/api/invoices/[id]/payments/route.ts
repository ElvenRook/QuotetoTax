import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { recordInvoicePayment, deleteInvoicePayment, tenantId } from "@/server/invoices";
import { invoicePaymentSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/invoices/[id]/payments — record a payment (PARTIAL → PAID)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `payment:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 30, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await readJson(req);
    const parsed = invoicePaymentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid payment", 400, parsed.error.flatten().fieldErrors);
    }

    const invoice = await recordInvoicePayment(session.user.id, id, parsed.data);
    const lastPayment = invoice.payments[invoice.payments.length - 1];
    const businessId = await tenantId(session.user.id);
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
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `payment-del:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 20, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await readJson(req);
    const paymentId = (body?.paymentId ?? "") as string;
    if (!paymentId) return jsonError("paymentId is required", 400);

    const invoice = await deleteInvoicePayment(session.user.id, id, paymentId);
    const businessId = await tenantId(session.user.id);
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