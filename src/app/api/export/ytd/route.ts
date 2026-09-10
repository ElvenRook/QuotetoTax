import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getBusinessWithSettings } from "@/server/businesses";
import { buildYearToDateSummary } from "@/lib/calc/quarterly";
import { exportCsv, type ExportFormat } from "@/lib/export/csv-export";
import { handleApiError, jsonError } from "@/server/api-utils";
import { currentTaxYearAndQuarter } from "@/server/tax-quarters";

// GET /api/export/ytd?taxYear=X&format=flonancial|generic
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "tax:read");
    const url = new URL(req.url);

    const taxYearParam = url.searchParams.get("taxYear");
    const formatParam = url.searchParams.get("format") as ExportFormat | null;

    const taxYear = taxYearParam ? Number(taxYearParam) : undefined;

    if (taxYear && (!Number.isFinite(taxYear) || taxYear < 2000 || taxYear > 2100)) {
      return jsonError("Invalid tax year", 400);
    }

    const format: ExportFormat = formatParam === "generic" ? "generic" : "flonancial";

    const business = await getBusinessWithSettings(session.user.id, businessId);
    if (!business) return jsonError("Business not found", 404);

    const { taxYear: currentYear } = currentTaxYearAndQuarter();
    const targetYear = taxYear ?? currentYear;

    const accountingMethod = business.settings?.accountingMethod ?? "cash";
    const ytd = await buildYearToDateSummary(business.id, targetYear, accountingMethod);
    const result = exportCsv(ytd, format);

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
