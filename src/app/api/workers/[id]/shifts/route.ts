import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createWorkerShift, listWorkerShifts } from "@/server/workers";
import { workerShiftCreateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// GET /api/workers/[id]/shifts?from=&to=&unpaidOnly=1
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:read");
    const { id } = await params;
    const url = new URL(req.url);
    const from = url.searchParams.get("from");
    const to = url.searchParams.get("to");
    const shifts = await listWorkerShifts(businessId, {
      workerId: id,
      from: from ? new Date(from) : undefined,
      to: to ? new Date(to) : undefined,
      unpaidOnly: url.searchParams.get("unpaidOnly") === "1",
    });
    return jsonOk({ shifts });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/workers/[id]/shifts
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);
    const parsed = workerShiftCreateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the shift details", 400, parsed.error.flatten().fieldErrors);
    }
    const shift = await createWorkerShift(businessId, id, parsed.data);
    await writeAudit({
      action: "worker.shift_create",
      userId: session.user.id,
      businessId,
      metadata: { workerId: id, shiftId: shift.id },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "workers", id });
    return jsonOk({ shift }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
