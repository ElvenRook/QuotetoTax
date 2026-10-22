import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { db } from "@/server/db";
import { serializePushJob } from "@/server/xero-batch";
import { serializeQboPushJob } from "@/server/qbo-batch";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/push-jobs/[id]?provider=xero|quickbooks — poll job progress (2s
// interval from the UI). Tenant-scoped: another business's job id is a 404,
// never a leak. Defaults to "xero" for backward compat.
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");

    const bucketKey = `push-jobs-poll:${orgCtx.session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 60, windowMs: 60_000 });
    if (rl) return rl;

    const providerParam = new URL(req.url).searchParams.get("provider");
    const provider = providerParam === "quickbooks" || providerParam === "qbo" ? "quickbooks" : "xero";

    const { id } = await params;
    const job = await db.pushJob.findFirst({
      where: { id, businessId: orgCtx.businessId, provider },
    });
    if (!job) return jsonOk({ job: null }, 404);
    return jsonOk({ job: provider === "quickbooks" ? serializeQboPushJob(job) : serializePushJob(job) });
  } catch (e) {
    return handleApiError(e);
  }
}
