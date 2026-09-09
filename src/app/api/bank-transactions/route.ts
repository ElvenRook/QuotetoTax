import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { listTransactions } from "@/server/bank-import";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/bank-transactions — list transactions with optional filters
export async function GET(req: NextRequest) {
  try {
    const { session, businessId, role } = await requireOrg();
    authorize(role, "bank:read");
    const url = new URL(req.url);
    const status = url.searchParams.get("status") || undefined;
    const importId = url.searchParams.get("importId") || undefined;
    const transactions = await listTransactions(session.user.id, businessId, { status, importId });
    return jsonOk({ transactions });
  } catch (e) {
    return handleApiError(e);
  }
}
