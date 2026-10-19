import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { sendVariation } from "@/server/variations";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// POST /api/jobs/[id]/variations/[variationId]/send — DRAFT → SENT and mint
// the 30-day approval link. The URL is the capability: returned to the caller
// for copy-to-WhatsApp, deliberately NOT written to the audit log.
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

    const result = await sendVariation(businessId, variationId, session.user.id);
    await writeAudit({
      action: "job.variation_send",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, variationId, expiresAt: result.expiresAt.toISOString() },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ url: result.url, expiresAt: result.expiresAt.toISOString() });
  } catch (e) {
    return handleApiError(e);
  }
}
