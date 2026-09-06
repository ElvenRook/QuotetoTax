import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getJobForOwner, updateJobStatus } from "@/server/job-costing";
import { requireBusinessId } from "@/server/business-id";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { z } from "zod";

const updateStatusSchema = z.object({
  status: z.enum(["PLANNING", "IN_PROGRESS", "COMPLETED", "INVOICED"]),
});

// GET /api/jobs/[id]
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const job = await getJobForOwner(session.user.id, id);
    return jsonOk({ job });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/jobs/[id] — update status
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const body = await readJson(req);
    const parsed = updateStatusSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid status", 400, parsed.error.flatten().fieldErrors);
    }

    const job = await updateJobStatus(session.user.id, id, parsed.data.status);

    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "job.status",
      userId: session.user.id,
      businessId,
      metadata: { jobId: job.id, status: parsed.data.status },
      ip: getClientIp(req),
    });

    return jsonOk({ job });
  } catch (e) {
    return handleApiError(e);
  }
}
