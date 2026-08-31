import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getUnmatchedCount } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/bank-transactions/unmatched-count — for dashboard card
export async function GET(_req: NextRequest) {
  try {
    const session = await requireApiUser();
    const count = await getUnmatchedCount(session.user.id);
    return jsonOk({ count });
  } catch (e) {
    return handleApiError(e);
  }
}
