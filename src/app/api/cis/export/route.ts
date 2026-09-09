import { NextRequest, NextResponse } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { exportCisCsv } from "@/server/cis";
import { handleApiError, jsonError } from "@/server/api-utils";

// GET /api/cis/export?year=2026
export async function GET(req: NextRequest) {
  try {
    const { session, businessId, role } = await requireOrg();
    authorize(role, "cis:read");
    const url = new URL(req.url);
    const yearParam = url.searchParams.get("year");

    let year: number | undefined;
    if (yearParam) {
      const y = Number(yearParam);
      if (!Number.isFinite(y) || y < 2000 || y > 2100) {
        return jsonError("Invalid year", 400);
      }
      year = y;
    }

    const csv = await exportCisCsv(session.user.id, businessId, year);

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="cis-deductions${year ? `-${year}` : ""}.csv"`,
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
