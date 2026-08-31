import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { suggestMatches } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";

// POST /api/bank-transactions/[id]/suggest — suggest invoice/expense matches
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const result = await suggestMatches(session.user.id, id);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
