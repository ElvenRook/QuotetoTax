import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { db } from "@/server/db";
import { getBusinessIdForOwner } from "@/server/businesses";

const VALID_STUDENT_LOAN_PLANS = ["NONE", "PLAN_1", "PLAN_2", "PLAN_4", "POSTGRAD"];

// GET /api/self-assessment/[taxYear]/adjustments — load saved adjustments
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const session = await requireApiUser();
    const { taxYear: taxYearStr } = await params;
    const taxYear = Number(taxYearStr);

    if (!Number.isFinite(taxYear) || taxYear < 2000 || taxYear > 2100) {
      return jsonError("Invalid tax year", 400);
    }

    const businessId = await getBusinessIdForOwner(session.user.id);
    if (!businessId) return jsonError("Business not found", 404);

    const record = await db.taxAdjustment.findUnique({
      where: { businessId_taxYear: { businessId, taxYear } },
    });

    if (!record) {
      return jsonOk({
        employmentIncome: 0,
        savingsIncome: 0,
        dividendsIncome: 0,
        propertyIncome: 0,
        statePension: 0,
        pensionContributions: 0,
        marriageAllowance: 0,
        blindPersonAllowance: false,
        studentLoan: 0,
        studentLoanPlan: "NONE",
        giftAid: 0,
        childBenefitAmount: 0,
        taxAlreadyPaid: 0,
        paymentsOnAccount: 0,
      });
    }

    return jsonOk({
      employmentIncome: Number(record.employmentIncomePence),
      savingsIncome: Number(record.savingsIncomePence),
      dividendsIncome: Number(record.dividendsIncomePence),
      propertyIncome: Number(record.propertyIncomePence),
      statePension: Number(record.statePensionPence),
      pensionContributions: Number(record.pensionContributionsPence),
      marriageAllowance: Number(record.marriageAllowancePence),
      blindPersonAllowance: record.blindPersonAllowance,
      studentLoan: Number(record.studentLoanPence),
      studentLoanPlan: record.studentLoanPlan,
      giftAid: Number(record.giftAidPence),
      childBenefitAmount: Number(record.childBenefitAmountPence),
      taxAlreadyPaid: Number(record.taxAlreadyPaidPence),
      paymentsOnAccount: Number(record.paymentsOnAccountPence),
    });
  } catch (e) {
    return handleApiError(e);
  }
}

// PUT /api/self-assessment/[taxYear]/adjustments — save adjustments
export async function PUT(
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

    const businessId = await getBusinessIdForOwner(session.user.id);
    if (!businessId) return jsonError("Business not found", 404);

    const body = await req.json();

    const data: Record<string, unknown> = {};

    // BigInt fields (pence)
    const penceFields: Array<[string, string]> = [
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

    for (const [bodyKey, dbKey] of penceFields) {
      const v = body[bodyKey];
      if (v !== undefined) {
        const n = Number(v);
        if (Number.isFinite(n) && n >= 0) {
          data[dbKey] = BigInt(Math.round(n));
        }
      }
    }

    // Student loan plan (string)
    if ("studentLoanPlan" in body) {
      const plan = String(body.studentLoanPlan);
      if (VALID_STUDENT_LOAN_PLANS.includes(plan)) {
        data.studentLoanPlan = plan;
      }
    }

    // Blind Person's Allowance (boolean)
    if ("blindPersonAllowance" in body) {
      data.blindPersonAllowance = Boolean(body.blindPersonAllowance);
    }

    const record = await db.taxAdjustment.upsert({
      where: { businessId_taxYear: { businessId, taxYear } },
      create: { businessId, taxYear, ...data },
      update: data,
    });

    return jsonOk({
      employmentIncome: Number(record.employmentIncomePence),
      savingsIncome: Number(record.savingsIncomePence),
      dividendsIncome: Number(record.dividendsIncomePence),
      propertyIncome: Number(record.propertyIncomePence),
      statePension: Number(record.statePensionPence),
      pensionContributions: Number(record.pensionContributionsPence),
      marriageAllowance: Number(record.marriageAllowancePence),
      blindPersonAllowance: record.blindPersonAllowance,
      studentLoan: Number(record.studentLoanPence),
      studentLoanPlan: record.studentLoanPlan,
      giftAid: Number(record.giftAidPence),
      childBenefitAmount: Number(record.childBenefitAmountPence),
      taxAlreadyPaid: Number(record.taxAlreadyPaidPence),
      paymentsOnAccount: Number(record.paymentsOnAccountPence),
    });
  } catch (e) {
    return handleApiError(e);
  }
}
