import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { acceptQuoteToJob } from "@/server/job-costing";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";

// POST /api/quotations/[id]/accept-to-job — accept quote and create job
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "quotation:create");
    const { id } = await params;

    const bucketKey = `job:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const job = await acceptQuoteToJob(businessId, id);

    await writeAudit({
      action: "job.accept-quote",
      userId: session.user.id,
      businessId: job.businessId,
      metadata: { jobId: job.id, quotationId: id },
      ip: getClientIp(req),
    });

    return jsonOk({ job }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
