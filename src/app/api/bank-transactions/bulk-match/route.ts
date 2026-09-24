import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { bulkMatchByAmount } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

// POST /api/bank-transactions/bulk-match — bulk match by amount
export async function POST(_req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "bank:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const result = await bulkMatchByAmount(session.user.id, businessId);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
