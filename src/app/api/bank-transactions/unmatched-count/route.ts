import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getUnmatchedCount } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/bank-transactions/unmatched-count — for dashboard card
export async function GET(_req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "bank:read");
    const count = await getUnmatchedCount(session.user.id, businessId);
    return jsonOk({ count });
  } catch (e) {
    return handleApiError(e);
  }
}
