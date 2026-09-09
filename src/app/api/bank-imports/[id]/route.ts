import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { getImport } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/bank-imports/[id] — get import details + transactions
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { session, businessId, role } = await requireOrg();
    authorize(role, "bank:read");
    const { id } = await params;
    const result = await getImport(session.user.id, businessId, id);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
