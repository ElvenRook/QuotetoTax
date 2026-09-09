import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { bulkMatchByAmount } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";

// POST /api/bank-transactions/bulk-match — bulk match by amount
export async function POST(_req: NextRequest) {
  try {
    const { session, businessId, role } = await requireOrg();
    authorize(role, "bank:update");
    const result = await bulkMatchByAmount(session.user.id, businessId);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
