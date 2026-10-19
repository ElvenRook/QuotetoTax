import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { revokeVariation } from "@/server/variations";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// POST /api/jobs/[id]/variations/[variationId]/revoke — SENT → DRAFT; every
// live share token for the variation is revoked with it.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; variationId: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id, variationId } = await params;

    await revokeVariation(businessId, variationId);
    await writeAudit({
      action: "job.variation_revoke",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, variationId },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
