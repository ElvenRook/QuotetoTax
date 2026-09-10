import { NextRequest, NextResponse } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { exportVatCsv } from "@/server/vat";
import { handleApiError, jsonError } from "@/server/api-utils";

// GET /api/vat/export?periodStart=...&periodEnd=...
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "vat:read");
    const url = new URL(req.url);
    const startParam = url.searchParams.get("periodStart");
    const endParam = url.searchParams.get("periodEnd");

    if (!startParam || !endParam) {
      return jsonError("periodStart and periodEnd are required", 400);
    }

    const periodStart = new Date(startParam);
    const periodEnd = new Date(endParam);
    if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) {
      return jsonError("Invalid date format", 400);
    }

    const csv = await exportVatCsv(session.user.id, businessId, periodStart, periodEnd);

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="vat-transactions.csv"`,
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
