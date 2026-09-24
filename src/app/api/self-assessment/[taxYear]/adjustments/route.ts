import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { db } from "@/server/db";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const VALID_STUDENT_LOAN_PLANS = ["NONE", "PLAN_1", "PLAN_2", "PLAN_4", "POSTGRAD"];

const moneyValue = z.union([z.number(), z.string()]).optional();

const AdjustmentsBodySchema = z
  .object({
    employmentIncome: moneyValue,
    savingsIncome: moneyValue,
    dividendsIncome: moneyValue,
    propertyIncome: moneyValue,
    statePension: moneyValue,
    pensionContributions: moneyValue,
    marriageAllowance: moneyValue,
    studentLoan: moneyValue,
    giftAid: moneyValue,
    childBenefitAmount: moneyValue,
    taxAlreadyPaid: moneyValue,
    paymentsOnAccount: moneyValue,
    studentLoanPlan: z.string().optional(),
    blindPersonAllowance: z.boolean().optional(),
  })
  .passthrough();

// GET /api/self-assessment/[taxYear]/adjustments — load saved adjustments
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const { businessId } = orgCtx;
    const { taxYear: taxYearStr } = await params;
    const taxYear = Number(taxYearStr);

    if (!Number.isFinite(taxYear) || taxYear < 2000 || taxYear > 2100) {
      return jsonError("Invalid tax year", 400);
    }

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
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:create");
    const _rl = rateLimitHeaders(`mut:put:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { businessId } = orgCtx;
    const { taxYear: taxYearStr } = await params;
    const taxYear = Number(taxYearStr);

    if (!Number.isFinite(taxYear) || taxYear < 2000 || taxYear > 2100) {
      return jsonError("Invalid tax year", 400);
    }

    const body = await req.json();
    const parsed = AdjustmentsBodySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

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
