import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getCertificateSummary } from "@/server/certificates";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/certificates/summary — compliance dashboard data
export async function GET(_req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "certificate:read");

    const summary = await getCertificateSummary(businessId);
    return jsonOk(summary);
  } catch (e) {
    return handleApiError(e);
  }
}
