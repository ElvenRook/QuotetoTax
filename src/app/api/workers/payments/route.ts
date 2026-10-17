import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createWorkerPaymentRun, listWorkerPayments } from "@/server/workers";
import { workerPaymentRunSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";
import type { WorkerPaymentStatus } from "@/lib/worker-calc";

// GET /api/workers/payments?workerId=&status=&from=&to=
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:read");
    const url = new URL(req.url);
    const status = url.searchParams.get("status") as WorkerPaymentStatus | null;
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const payments = await listWorkerPayments(businessId, {
      workerId: url.searchParams.get("workerId") ?? undefined,
      status: status && ["DRAFT", "APPROVED", "PAID", "CANCELLED"].includes(status) ? status : undefined,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
    });
    return jsonOk({ payments });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/workers/payments — create a draft payment run
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:pay");
    const rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (rl) return rl;
    const body = await readJson(req);
    const parsed = workerPaymentRunSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the payment run", 400, parsed.error.flatten().fieldErrors);
    }
    const payments = await createWorkerPaymentRun(businessId, parsed.data);
    await writeAudit({
      action: "worker.payment_run",
      userId: session.user.id,
      businessId,
      metadata: { count: payments.length, paymentIds: payments.map((p) => p.id).join(",") },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "workers", id: payments[0]?.workerId ?? "" });
    return jsonOk({ payments }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
