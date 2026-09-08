import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { bouncePayment } from "@/server/invoices";
import { bouncePaymentSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { requireBusinessId } from "@/server/business-id";

// PATCH /api/invoices/[id]/payments/[paymentId]/bounce — mark a payment as bounced (dishonoured)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; paymentId: string }> },
) {
  try {
    const session = await requireApiUser();
    const { id, paymentId } = await params;

    const bucketKey = `payment-bounce:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = bouncePaymentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const invoice = await bouncePayment(session.user.id, id, paymentId, parsed.data.bounceReason);
    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "invoice.payment.bounced",
      userId: session.user.id,
      businessId,
      invoiceId: invoice.id,
      metadata: {
        invoiceNumber: invoice.invoiceNumber,
        paymentId,
        status: invoice.status,
        bounceReason: parsed.data.bounceReason ?? null,
      },
      ip: getClientIp(req),
    });
    return jsonOk({ invoice });
  } catch (e) {
    return handleApiError(e);
  }
}
