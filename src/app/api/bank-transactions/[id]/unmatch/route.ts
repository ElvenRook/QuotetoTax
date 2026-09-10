import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { unmatchTransaction } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";

// POST /api/bank-transactions/[id]/unmatch — remove match
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "bank:update");
    const { id } = await params;
    const result = await unmatchTransaction(session.user.id, businessId, id);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
