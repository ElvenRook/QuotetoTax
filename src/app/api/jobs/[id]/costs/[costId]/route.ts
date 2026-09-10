import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { removeCostEntry } from "@/server/job-costing";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";

// DELETE /api/jobs/[id]/costs/[costId]
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; costId: string }> },
) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { costId } = await params;

    const bucketKey = `job-cost:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 }); if (rl) return rl;

    await removeCostEntry(businessId, costId);

    await writeAudit({
      action: "job-cost.delete",
      userId: session.user.id,
      businessId,
      metadata: { costId },
      ip: getClientIp(req),
    });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
