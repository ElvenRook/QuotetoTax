import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { bulkMatchByAmount } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";

// POST /api/bank-transactions/bulk-match — bulk match by amount
export async function POST(_req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "bank:update");
    const result = await bulkMatchByAmount(session.user.id, businessId);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
