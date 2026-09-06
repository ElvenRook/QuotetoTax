import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { removeCostEntry } from "@/server/job-costing";
import { requireBusinessId } from "@/server/business-id";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";

// DELETE /api/jobs/[id]/costs/[costId]
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; costId: string }> },
) {
  try {
    const session = await requireApiUser();
    const { costId } = await params;

    const bucketKey = `job-cost:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 }); if (rl) return rl;

    await removeCostEntry(session.user.id, costId);

    const businessId = await requireBusinessId(session.user.id);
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
