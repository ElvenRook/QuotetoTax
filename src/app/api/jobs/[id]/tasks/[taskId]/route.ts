import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { deleteJobTask, setJobTaskStatus, updateJobTask } from "@/server/job-tasks";
import { jobTaskUpdateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

const patchSchema = jobTaskUpdateSchema.extend({
  status: z.enum(["OPEN", "DONE"]).optional(),
});

// PATCH /api/jobs/[id]/tasks/[taskId] — field updates and/or status transition
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; taskId: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id, taskId } = await params;

    const body = await readJson(req);
    const parsed = patchSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the task details", 400, parsed.error.flatten().fieldErrors);
    }
    const { status, ...fields } = parsed.data;
    if (status === undefined && Object.keys(fields).length === 0) {
      return jsonError("Nothing to update", 400);
    }

    let task = await updateJobTask(businessId, taskId, session.user.id, fields);
    if (status !== undefined) {
      task = await setJobTaskStatus(businessId, taskId, session.user.id, status);
    }

    await writeAudit({
      action: status !== undefined ? "job.task_status" : "job.task_update",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, taskId, ...(status ? { status } : {}) },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ task });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/jobs/[id]/tasks/[taskId]
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; taskId: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id, taskId } = await params;

    await deleteJobTask(businessId, taskId, session.user.id);
    await writeAudit({
      action: "job.task_delete",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, taskId },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
