import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { disposeAsset } from "@/server/assets";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";

// POST /api/assets/[id]/dispose
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "asset:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;

    const asset = await disposeAsset(session.user.id, businessId, id, new Date());

    await writeAudit({
      action: "asset.dispose",
      userId: session.user.id,
      businessId,
      metadata: { assetId: id },
      ip: getClientIp(_req),
    });

    return jsonOk({ asset });
  } catch (e) {
    return handleApiError(e);
  }
}
