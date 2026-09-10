import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getVatHistory } from "@/server/vat";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/vat/computations — list past VAT computations
export async function GET() {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "vat:read");
    const computations = await getVatHistory(session.user.id, businessId);
    return jsonOk({ computations });
  } catch (e) {
    return handleApiError(e);
  }
}
