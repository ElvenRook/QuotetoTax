import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { acceptQuoteToJob } from "@/server/job-costing";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";

// POST /api/quotations/[id]/accept-to-job — accept quote and create job
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `job:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const job = await acceptQuoteToJob(session.user.id, id);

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
