import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getImport } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/bank-imports/[id] — get import details + transactions
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const result = await getImport(session.user.id, id);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
