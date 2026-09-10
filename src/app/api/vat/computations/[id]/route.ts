import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getVatComputation } from "@/server/vat";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/vat/computations/[id] — get a single VAT computation
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "vat:read");
    const { id } = await params;
    const computation = await getVatComputation(session.user.id, businessId, id);
    return jsonOk({ computation });
  } catch (e) {
    return handleApiError(e);
  }
}
