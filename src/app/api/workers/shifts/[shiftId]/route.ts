import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { updateWorkerShift, deleteWorkerShift } from "@/server/workers";
import { workerShiftUpdateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// PATCH /api/workers/shifts/[shiftId]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ shiftId: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { shiftId } = await params;
    const body = await readJson(req);
    const parsed = workerShiftUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the shift details", 400, parsed.error.flatten().fieldErrors);
    }
    const shift = await updateWorkerShift(businessId, shiftId, parsed.data);
    await writeAudit({
      action: "worker.shift_update",
      userId: session.user.id,
      businessId,
      metadata: { shiftId: shift.id },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "workers", id: shift.workerId });
    return jsonOk({ shift });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/workers/shifts/[shiftId]
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ shiftId: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:update");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { shiftId } = await params;
    await deleteWorkerShift(businessId, shiftId);
    await writeAudit({
      action: "worker.shift_delete",
      userId: session.user.id,
      businessId,
      metadata: { shiftId },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "workers", id: shiftId });
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
