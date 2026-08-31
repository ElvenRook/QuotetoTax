import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getMileageSummary } from "@/server/mileage";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";

// GET /api/mileage/summary?taxYear=2026
export async function GET(req: NextRequest) {
  try {
    const session = await requireApiUser();
    const url = new URL(req.url);
    const yearParam = url.searchParams.get("taxYear");

    let taxYear: number | undefined;
    if (yearParam) {
      taxYear = Number(yearParam);
      if (!Number.isFinite(taxYear) || taxYear < 2000 || taxYear > 2100) {
        return jsonError("Invalid tax year", 400);
      }
    }

    const summary = await getMileageSummary(session.user.id, taxYear);
    return jsonOk(summary);
  } catch (e) {
    return handleApiError(e);
  }
}
