import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getWorkerPayment, setWorkerPaymentStatus, deleteWorkerPayment } from "@/server/workers";
import { workerPaymentTransitionSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// GET /api/workers/payments/[paymentId]
export async function GET(_req: NextRequest, { params }: { params: Promise<{ paymentId: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:read");
    const { paymentId } = await params;
    const payment = await getWorkerPayment(businessId, paymentId);
    return jsonOk({ payment });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/workers/payments/[paymentId] — state-machine transition
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ paymentId: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:pay");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { paymentId } = await params;
    const body = await readJson(req);
    const parsed = workerPaymentTransitionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the payment details", 400, parsed.error.flatten().fieldErrors);
    }
    const payment = await setWorkerPaymentStatus(businessId, paymentId, parsed.data.status, {
      method: parsed.data.method,
    });
    await writeAudit({
      action: `worker.payment_${parsed.data.status.toLowerCase()}`,
      userId: session.user.id,
      businessId,
      metadata: { paymentId: payment.id, status: payment.status, workerId: payment.workerId },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "workers", id: payment.workerId });
    return jsonOk({ payment });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/workers/payments/[paymentId] — draft only
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ paymentId: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:pay");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { paymentId } = await params;
    await deleteWorkerPayment(businessId, paymentId);
    await writeAudit({
      action: "worker.payment_delete",
      userId: session.user.id,
      businessId,
      metadata: { paymentId },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "workers", id: paymentId });
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
