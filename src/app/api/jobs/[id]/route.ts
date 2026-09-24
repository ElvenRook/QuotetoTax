import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getJobForOwner, updateJobStatus } from "@/server/job-costing";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const updateStatusSchema = z.object({
  status: z.enum(["PLANNING", "IN_PROGRESS", "COMPLETED", "INVOICED"]),
});

// GET /api/jobs/[id]
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:read");
    const { id } = await params;
    const job = await getJobForOwner(businessId, id);
    return jsonOk({ job });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/jobs/[id] — update status
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;

    const body = await readJson(req);
    const parsed = updateStatusSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid status", 400, parsed.error.flatten().fieldErrors);
    }

    const job = await updateJobStatus(session.user.id, businessId, id, parsed.data.status);

    await writeAudit({
      action: "job.status",
      userId: session.user.id,
      businessId,
      metadata: { jobId: job.id, status: parsed.data.status },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id: job.id });
    return jsonOk({ job });
  } catch (e) {
    return handleApiError(e);
  }
}
