import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createJobTask, listJobTasks } from "@/server/job-tasks";
import { jobTaskCreateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// GET /api/jobs/[id]/tasks
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:read");
    const { id } = await params;
    const tasks = await listJobTasks(businessId, id);
    return jsonOk({ tasks });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/jobs/[id]/tasks
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);
    const parsed = jobTaskCreateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the task details", 400, parsed.error.flatten().fieldErrors);
    }
    const task = await createJobTask(businessId, id, session.user.id, parsed.data);
    await writeAudit({
      action: "job.task_create",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, taskId: task.id },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ task }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
