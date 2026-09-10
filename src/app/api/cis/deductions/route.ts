import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getCisDeductions } from "@/server/cis";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";

// GET /api/cis/deductions?year=2026
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "cis:read");
    const url = new URL(req.url);
    const yearParam = url.searchParams.get("year");

    let year: number | undefined;
    if (yearParam) {
      year = Number(yearParam);
      if (!Number.isFinite(year) || year < 2000 || year > 2100) {
        return jsonError("Invalid year", 400);
      }
    }

    const deductions = await getCisDeductions(session.user.id, businessId, year);
    return jsonOk({ deductions });
  } catch (e) {
    return handleApiError(e);
  }
}
