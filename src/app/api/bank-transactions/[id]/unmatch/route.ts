import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { unmatchTransaction } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";

// POST /api/bank-transactions/[id]/unmatch — remove match
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const result = await unmatchTransaction(session.user.id, id);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
