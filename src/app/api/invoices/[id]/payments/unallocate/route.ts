import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { unallocatePayment } from "@/server/invoices";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { requireBusinessId } from "@/server/business-id";

// DELETE /api/invoices/[id]/payments/unallocate — reverse a credit note allocation
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `unalloc:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const paymentId = (body?.paymentId ?? "") as string;
    if (!paymentId) return jsonError("paymentId is required", 400);

    const invoice = await unallocatePayment(session.user.id, id, paymentId);
    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "credit-note.unallocated",
      userId: session.user.id,
      businessId,
      invoiceId: invoice.id,
      metadata: { invoiceNumber: invoice.invoiceNumber, status: invoice.status, paymentId },
      ip: getClientIp(req),
    });
    return jsonOk({ invoice });
  } catch (e) {
    return handleApiError(e);
  }
}
