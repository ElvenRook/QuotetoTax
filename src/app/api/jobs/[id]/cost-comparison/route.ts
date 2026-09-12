import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { getCostComparison } from "@/server/job-costing";

/** GET /api/jobs/[id]/cost-comparison — quotation estimates vs actual cost entries */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "job:read");
    const { id } = await params;

    const comparison = await getCostComparison(org.businessId, id);
    return jsonOk(comparison);
  } catch (e) {
    return handleApiError(e);
  }
}
