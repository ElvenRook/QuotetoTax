import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { clearPayment } from "@/server/invoices";
import { clearPaymentSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { requireBusinessId } from "@/server/business-id";

// PATCH /api/invoices/[id]/payments/[paymentId]/clear — mark a pending payment as cleared
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; paymentId: string }> },
) {
  try {
    const session = await requireApiUser();
    const { id, paymentId } = await params;

    const bucketKey = `payment-clear:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = clearPaymentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const invoice = await clearPayment(session.user.id, id, paymentId);
    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "invoice.payment.cleared",
      userId: session.user.id,
      businessId,
      invoiceId: invoice.id,
      metadata: {
        invoiceNumber: invoice.invoiceNumber,
        paymentId,
        status: invoice.status,
      },
      ip: getClientIp(req),
    });
    return jsonOk({ invoice });
  } catch (e) {
    return handleApiError(e);
  }
}
