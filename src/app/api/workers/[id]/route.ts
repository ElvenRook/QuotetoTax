import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getWorker, updateWorker, softDeleteWorker } from "@/server/workers";
import { workerUpdateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// GET /api/workers/[id]
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:read");
    const { id } = await params;
    const worker = await getWorker(businessId, id);
    return jsonOk({ worker });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/workers/[id]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);
    const parsed = workerUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the worker details", 400, parsed.error.flatten().fieldErrors);
    }
    const worker = await updateWorker(businessId, id, parsed.data);
    await writeAudit({
      action: "worker.update",
      userId: session.user.id,
      businessId,
      metadata: { workerId: worker.id },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "workers", id: worker.id });
    return jsonOk({ worker });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/workers/[id] — soft delete (payment history preserved)
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:delete");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    await softDeleteWorker(businessId, id);
    await writeAudit({
      action: "worker.delete",
      userId: session.user.id,
      businessId,
      metadata: { workerId: id },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "workers", id });
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
