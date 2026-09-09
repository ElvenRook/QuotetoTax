import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { getVatComputation } from "@/server/vat";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/vat/computations/[id] — get a single VAT computation
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { session, businessId, role } = await requireOrg();
    authorize(role, "vat:read");
    const { id } = await params;
    const computation = await getVatComputation(session.user.id, businessId, id);
    return jsonOk({ computation });
  } catch (e) {
    return handleApiError(e);
  }
}
