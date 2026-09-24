import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { suggestMatches } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

// POST /api/bank-transactions/[id]/suggest — suggest invoice/expense matches
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "bank:read");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const result = await suggestMatches(session.user.id, businessId, id);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
