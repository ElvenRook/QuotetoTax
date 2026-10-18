import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { deleteJobTasks } from "@/server/job-tasks";
import { taskBatchDeleteSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// POST /api/jobs/[id]/tasks/batch-delete — delete many tasks (checklist delete);
// every id must belong to the job or the request 404s.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);
    const parsed = taskBatchDeleteSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the task ids", 400, parsed.error.flatten().fieldErrors);
    }
    const result = await deleteJobTasks(businessId, id, session.user.id, parsed.data.taskIds);
    await writeAudit({
      action: "job.task_batch_delete",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, deleted: result.deleted },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
