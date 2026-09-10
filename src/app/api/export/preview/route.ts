import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getBusinessWithSettings } from "@/server/businesses";
import { buildQuarterSummary, buildYearToDateSummary } from "@/lib/calc/quarterly";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { currentTaxYearAndQuarter } from "@/server/tax-quarters";

// GET /api/export/preview?taxYear=X&quarter=Y — single quarter summary
// GET /api/export/preview?taxYear=X — full year-to-date summary
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "tax:read");
    const url = new URL(req.url);

    const taxYearParam = url.searchParams.get("taxYear");
    const quarterParam = url.searchParams.get("quarter");

    const taxYear = taxYearParam ? Number(taxYearParam) : undefined;
    const quarter = quarterParam ? Number(quarterParam) : undefined;

    if (taxYear && (!Number.isFinite(taxYear) || taxYear < 2000 || taxYear > 2100)) {
      return jsonError("Invalid tax year", 400);
    }
    if (quarter && (!Number.isFinite(quarter) || quarter < 1 || quarter > 4)) {
      return jsonError("Invalid quarter (must be 1-4)", 400);
    }

    const business = await getBusinessWithSettings(session.user.id, businessId);
    if (!business) return jsonError("Business not found", 404);

    const { taxYear: currentYear } = currentTaxYearAndQuarter();
    const targetYear = taxYear ?? currentYear;
    const accountingMethod = business.settings?.accountingMethod ?? "cash";

    if (quarter) {
      const summary = await buildQuarterSummary(business.id, targetYear, quarter, accountingMethod);
      return jsonOk(summary);
    }

    const ytd = await buildYearToDateSummary(business.id, targetYear, accountingMethod);
    return jsonOk(ytd);
  } catch (e) {
    return handleApiError(e);
  }
}
