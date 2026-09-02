import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { db } from "@/server/db";
import { getBusinessIdForOwner } from "@/server/businesses";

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
        pensionContributions: 0,
        marriageAllowance: 0,
        studentLoan: 0,
        giftAid: 0,
        taxAlreadyPaid: 0,
      });
    }

    return jsonOk({
      employmentIncome: record.employmentIncomePence,
      savingsIncome: record.savingsIncomePence,
      dividendsIncome: record.dividendsIncomePence,
      propertyIncome: record.propertyIncomePence,
      pensionContributions: record.pensionContributionsPence,
      marriageAllowance: record.marriageAllowancePence,
      studentLoan: record.studentLoanPence,
      giftAid: record.giftAidPence,
      taxAlreadyPaid: record.taxAlreadyPaidPence,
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
    const fields: Array<[string, string]> = [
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

    const data: Record<string, number> = {};
    for (const [bodyKey, dbKey] of fields) {
      const v = body[bodyKey];
      if (v !== undefined) {
        const n = Number(v);
        if (Number.isFinite(n) && n >= 0) {
          data[dbKey] = Math.round(n);
        }
      }
    }

    const record = await db.taxAdjustment.upsert({
      where: { businessId_taxYear: { businessId, taxYear } },
      create: { businessId, taxYear, ...data },
      update: data,
    });

    return jsonOk({
      employmentIncome: record.employmentIncomePence,
      savingsIncome: record.savingsIncomePence,
      dividendsIncome: record.dividendsIncomePence,
      propertyIncome: record.propertyIncomePence,
      pensionContributions: record.pensionContributionsPence,
      marriageAllowance: record.marriageAllowancePence,
      studentLoan: record.studentLoanPence,
      giftAid: record.giftAidPence,
      taxAlreadyPaid: record.taxAlreadyPaidPence,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
