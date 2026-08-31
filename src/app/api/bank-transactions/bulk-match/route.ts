import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { bulkMatchByAmount } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";

// POST /api/bank-transactions/bulk-match — bulk match by amount
export async function POST(_req: NextRequest) {
  try {
    const session = await requireApiUser();
    const result = await bulkMatchByAmount(session.user.id);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
