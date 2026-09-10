import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listJobs, createJobCosting } from "@/server/job-costing";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";
import { z } from "zod";

const createJobSchema = z.object({
  quotationId: z.string().min(1),
});

// GET /api/jobs?status=PLANNING
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:read");
    const url = new URL(req.url);
    const status = url.searchParams.get("status") ?? undefined;

    if (status && !["PLANNING", "IN_PROGRESS", "COMPLETED", "INVOICED"].includes(status)) {
      return jsonError("Invalid status filter", 400);
    }

    const jobs = await listJobs(session.user.id, businessId, { status });
    return jsonOk({ jobs });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/jobs — create from accepted quotation
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:create");

    const bucketKey = `job:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = createJobSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const job = await createJobCosting(session.user.id, businessId, parsed.data.quotationId);

    await writeAudit({
      action: "job.create",
      userId: session.user.id,
      businessId,
      metadata: { jobId: job.id, quotationId: job.quotationId },
      ip: getClientIp(req),
    });

    return jsonOk({ job }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
