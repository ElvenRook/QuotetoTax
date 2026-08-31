import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { buildSelfAssessment, type TaxAdjustments } from "@/server/self-assessment";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";

function parseAdjustments(searchParams: URLSearchParams): Partial<TaxAdjustments> {
  const adj: Partial<TaxAdjustments> = {};
  const fields: Array<[string, keyof TaxAdjustments]> = [
    ["employmentIncome", "employmentIncomePence"],
    ["savingsIncome", "savingsIncomePence"],
    ["dividendsIncome", "dividendsIncomePence"],
    ["propertyIncome", "propertyIncomePence"],
    ["pensionContributions", "pensionContributionsPence"],
    ["marriageAllowance", "marriageAllowancePence"],
    ["studentLoan", "studentLoanPence"],
    ["giftAid", "giftAidPence"],
    ["taxAlreadyPaid", "taxAlreadyPaidPence"],
  ];
  for (const [param, key] of fields) {
    const v = searchParams.get(param);
    if (v !== null) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) adj[key] = Math.round(n);
    }
  }
  return adj;
}

// GET /api/self-assessment/[taxYear] — get self-assessment summary for a tax year
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const session = await requireApiUser();
    const { taxYear: taxYearStr } = await params;
    const taxYear = Number(taxYearStr);

    if (!Number.isFinite(taxYear) || taxYear < 2000 || taxYear > 2100) {
      return jsonError("Invalid tax year", 400);
    }

    const { searchParams } = new URL(req.url);
    const accountingMethod = searchParams.get("method") === "accruals" ? "accruals" : "cash";
    const adjustments = parseAdjustments(searchParams);

    const result = await buildSelfAssessment(session.user.id, taxYear, accountingMethod, adjustments);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
