import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getBusinessWithSettings } from "@/server/businesses";
import { buildQuarterSummary } from "@/lib/calc/quarterly";
import { exportCsv, type ExportFormat } from "@/lib/export/csv-export";
import { handleApiError, jsonError } from "@/server/api-utils";
import { currentTaxYearAndQuarter } from "@/server/tax-quarters";

// GET /api/export/quarter?taxYear=X&quarter=Y&format=flonancial|generic
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "tax:read");
    const url = new URL(req.url);

    const taxYearParam = url.searchParams.get("taxYear");
    const quarterParam = url.searchParams.get("quarter");
    const formatParam = url.searchParams.get("format") as ExportFormat | null;

    const taxYear = taxYearParam ? Number(taxYearParam) : undefined;
    const quarter = quarterParam ? Number(quarterParam) : undefined;

    if (taxYear && (!Number.isFinite(taxYear) || taxYear < 2000 || taxYear > 2100)) {
      return jsonError("Invalid tax year", 400);
    }
    if (quarter && (!Number.isFinite(quarter) || quarter < 1 || quarter > 4)) {
      return jsonError("Invalid quarter (must be 1-4)", 400);
    }

    const format: ExportFormat = formatParam === "generic" ? "generic" : "flonancial";

    const business = await getBusinessWithSettings(session.user.id, businessId);
    if (!business) return jsonError("Business not found", 404);

    const { taxYear: currentYear, quarter: currentQtr } = currentTaxYearAndQuarter();
    const targetYear = taxYear ?? currentYear;
    const targetQuarter = quarter ?? currentQtr;

    const accountingMethod = business.settings?.accountingMethod ?? "cash";
    const summary = await buildQuarterSummary(business.id, targetYear, targetQuarter, accountingMethod);
    const result = exportCsv(summary, format);

    return new Response(result.csv, {
      status: 200,
      headers: {
        "Content-Type": result.mimeType,
        "Content-Disposition": `attachment; filename="${result.filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (e) {
    return handleApiError(e);
  }
}
