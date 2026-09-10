import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { bouncePayment } from "@/server/invoices";
import { bouncePaymentSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// PATCH /api/invoices/[id]/payments/[paymentId]/bounce — mark a payment as bounced (dishonoured)
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; paymentId: string }> },
) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id, paymentId } = await params;

    const bucketKey = `payment-bounce:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = bouncePaymentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const invoice = await bouncePayment(businessId, id, paymentId, session.user.id, parsed.data.bounceReason);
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
