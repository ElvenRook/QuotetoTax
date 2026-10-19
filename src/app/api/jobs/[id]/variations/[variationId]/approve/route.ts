import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { approveVariation } from "@/server/variations";
import { variationApproveSchema } from "@/lib/validators";
import { handleApiError, jsonOk, jsonError, getClientIp, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { broadcast } from "@/server/broadcast";

// POST /api/jobs/[id]/variations/[variationId]/approve — in-person approval:
// the owner types the customer's name as the e-signature. Runs the same money
// path as the share link (claim → revision snapshot → append line → recompute).
// Audit + webhook are written by the DAO with the actionor's context.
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

    const body = await readJson(req);
    const parsed = variationApproveSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Name is required to accept.", 400, parsed.error.flatten().fieldErrors);
    }

    const result = await approveVariation(
      businessId,
      variationId,
      {
        name: parsed.data.name,
        ipAddress: getClientIp(req),
        userAgent: req.headers.get("user-agent")?.slice(0, 200) ?? null,
      },
      { source: "owner", actorId: session.user.id },
    );
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ variation: result });
  } catch (e) {
    return handleApiError(e);
  }
}
