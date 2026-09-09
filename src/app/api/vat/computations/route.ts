import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { getVatHistory } from "@/server/vat";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/vat/computations — list past VAT computations
export async function GET() {
  try {
    const { session, businessId, role } = await requireOrg();
    authorize(role, "vat:read");
    const computations = await getVatHistory(session.user.id, businessId);
    return jsonOk({ computations });
  } catch (e) {
    return handleApiError(e);
  }
}
