import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { getUnmatchedCount } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/bank-transactions/unmatched-count — for dashboard card
export async function GET(_req: NextRequest) {
  try {
    const { session, businessId, role } = await requireOrg();
    authorize(role, "bank:read");
    const count = await getUnmatchedCount(session.user.id, businessId);
    return jsonOk({ count });
  } catch (e) {
    return handleApiError(e);
  }
}
