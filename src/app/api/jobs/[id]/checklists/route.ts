import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createChecklist, getChecklistPickerData } from "@/server/job-tasks";
import { jobChecklistSpawnSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// GET /api/jobs/[id]/checklists — picker data: trade-sorted templates + line-item count
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:read");
    const { id } = await params;
    const data = await getChecklistPickerData(businessId, id);
    return jsonOk(data);
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/jobs/[id]/checklists — spawn a checklist from items or a saved template
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);
    const parsed = jobChecklistSpawnSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the checklist details", 400, parsed.error.flatten().fieldErrors);
    }
    const tasks = await createChecklist(businessId, id, session.user.id, parsed.data);
    await writeAudit({
      action: "job.checklist_spawn",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, name: parsed.data.name, count: tasks.length },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ tasks }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
