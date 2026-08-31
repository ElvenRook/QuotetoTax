import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getCisDeductions } from "@/server/cis";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";

// GET /api/cis/deductions?year=2026
export async function GET(req: NextRequest) {
  try {
    const session = await requireApiUser();
    const url = new URL(req.url);
    const yearParam = url.searchParams.get("year");

    let year: number | undefined;
    if (yearParam) {
      year = Number(yearParam);
      if (!Number.isFinite(year) || year < 2000 || year > 2100) {
        return jsonError("Invalid year", 400);
      }
    }

    const deductions = await getCisDeductions(session.user.id, year);
    return jsonOk({ deductions });
  } catch (e) {
    return handleApiError(e);
  }
}
