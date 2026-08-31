import { NextRequest, NextResponse } from "next/server";
import { requireApiUser } from "@/server/session";
import { exportMileageCsv, getTaxYearForDate } from "@/server/mileage";
import { handleApiError, jsonError } from "@/server/api-utils";

// GET /api/mileage/export?taxYear=2026
export async function GET(req: NextRequest) {
  try {
    const session = await requireApiUser();
    const url = new URL(req.url);
    const yearParam = url.searchParams.get("taxYear");

    let taxYear: number;
    if (yearParam) {
      taxYear = Number(yearParam);
      if (!Number.isFinite(taxYear) || taxYear < 2000 || taxYear > 2100) {
        return jsonError("Invalid tax year", 400);
      }
    } else {
      taxYear = getTaxYearForDate(new Date());
    }

    const csv = await exportMileageCsv(session.user.id, taxYear);

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="mileage-${taxYear}.csv"`,
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
