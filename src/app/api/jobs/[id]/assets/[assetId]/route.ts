import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { unassignAssetFromJob } from "@/server/assets";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";

// DELETE /api/jobs/[id]/assets/[assetId] — unassign asset
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; assetId: string }> },
) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id, assetId } = await params;

    await unassignAssetFromJob(session.user.id, businessId, id, assetId);

    await writeAudit({
      action: "job.asset.unassign",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, assetId },
      ip: getClientIp(_req),
    });

    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
