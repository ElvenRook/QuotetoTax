import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { buildSelfAssessment, type TaxAdjustments } from "@/server/self-assessment";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";

const VALID_STUDENT_LOAN_PLANS = ["NONE", "PLAN_1", "PLAN_2", "PLAN_4", "POSTGRAD"];

function parseAdjustments(searchParams: URLSearchParams): Partial<TaxAdjustments> {
  const adj: Partial<TaxAdjustments> = {};
  const fields: Array<[string, keyof TaxAdjustments]> = [
    ["employmentIncome", "employmentIncomePence"],
    ["savingsIncome", "savingsIncomePence"],
    ["dividendsIncome", "dividendsIncomePence"],
    ["propertyIncome", "propertyIncomePence"],
    ["statePension", "statePensionPence"],
    ["pensionContributions", "pensionContributionsPence"],
    ["marriageAllowance", "marriageAllowancePence"],
    ["studentLoan", "studentLoanPence"],
    ["giftAid", "giftAidPence"],
    ["childBenefitAmount", "childBenefitAmountPence"],
    ["taxAlreadyPaid", "taxAlreadyPaidPence"],
    ["paymentsOnAccount", "paymentsOnAccountPence"],
  ];
  for (const [param, key] of fields) {
    const v = searchParams.get(param);
    if (v !== null) {
      const n = Number(v);
      if (Number.isFinite(n) && n >= 0) {
        (adj as Record<string, unknown>)[key] = Math.round(n);
      }
    }
  }
  // Student loan plan
  const plan = searchParams.get("studentLoanPlan");
  if (plan && VALID_STUDENT_LOAN_PLANS.includes(plan)) {
    adj.studentLoanPlan = plan;
  }
  // Blind Person's Allowance
  const bpa = searchParams.get("blindPersonAllowance");
  if (bpa === "true" || bpa === "1") {
    adj.blindPersonAllowance = true;
  }
  return adj;
}

// GET /api/self-assessment/[taxYear] — get self-assessment summary for a tax year
export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const { taxYear: taxYearStr } = await params;
    const taxYear = Number(taxYearStr);

    if (!Number.isFinite(taxYear) || taxYear < 2000 || taxYear > 2100) {
      return jsonError("Invalid tax year", 400);
    }

    const { searchParams } = new URL(req.url);
    const accountingMethod = searchParams.get("method") === "accruals" ? "accruals" : "cash";
    const adjustments = parseAdjustments(searchParams);

    const result = await buildSelfAssessment(orgCtx.session.user.id, taxYear, accountingMethod, adjustments);
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
