import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { listJobs, createJobCosting } from "@/server/job-costing";
import { tenantId } from "@/server/quotations";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimit } from "@/server/rate-limit";
import { z } from "zod";

const createJobSchema = z.object({
  quotationId: z.string().min(1),
});

// GET /api/jobs?status=PLANNING
export async function GET(req: NextRequest) {
  try {
    const session = await requireApiUser();
    const url = new URL(req.url);
    const status = url.searchParams.get("status") ?? undefined;

    if (status && !["PLANNING", "IN_PROGRESS", "COMPLETED", "INVOICED"].includes(status)) {
      return jsonError("Invalid status filter", 400);
    }

    const jobs = await listJobs(session.user.id, { status });
    return jsonOk({ jobs });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/jobs — create from accepted quotation
export async function POST(req: NextRequest) {
  try {
    const session = await requireApiUser();

    const bucketKey = `job:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 30, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await readJson(req);
    const parsed = createJobSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const job = await createJobCosting(session.user.id, parsed.data.quotationId);

    const businessId = await tenantId(session.user.id);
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
