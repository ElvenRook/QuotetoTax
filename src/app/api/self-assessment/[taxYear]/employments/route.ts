import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { db } from "@/server/db";
import {
  parseTaxYear,
  requireBusinessId,
  toPence,
  toDate,
  bigintToNumber,
} from "@/server/tax-helpers";

function toEmploymentJson(record: {
  id: string;
  businessId: string;
  taxYear: number;
  employerName: string;
  payeReference: string | null;
  taxCode: string | null;
  dateStarted: Date | null;
  dateEnded: Date | null;
  grossPayPence: bigint;
  taxDeductedPence: bigint;
  nicDeductedPence: bigint;
  benefitsInKindPence: bigint;
  expensesBenefitPence: bigint;
  statutoryPaymentsPence: bigint;
}) {
  const plain = bigintToNumber(
    record,
    "grossPayPence",
    "taxDeductedPence",
    "nicDeductedPence",
    "benefitsInKindPence",
    "expensesBenefitPence",
    "statutoryPaymentsPence",
  );
  return {
    ...plain,
    dateStarted: plain.dateStarted?.toISOString() ?? null,
    dateEnded: plain.dateEnded?.toISOString() ?? null,
  };
}

// GET /api/self-assessment/[taxYear]/employments — list employment records
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const session = await requireApiUser();
    const taxYear = parseTaxYear((await params).taxYear);
    const businessId = await requireBusinessId(session.user.id);

    const records = await db.employmentIncome.findMany({
      where: { businessId, taxYear },
      orderBy: { createdAt: "asc" },
    });

    return jsonOk(records.map(toEmploymentJson));
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/self-assessment/[taxYear]/employments — create employment record
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const session = await requireApiUser();
    const taxYear = parseTaxYear((await params).taxYear);
    const businessId = await requireBusinessId(session.user.id);

    const body = await req.json();
    if (!body.employerName || typeof body.employerName !== "string") {
      return jsonError("employerName is required", 400);
    }

    const record = await db.employmentIncome.create({
      data: {
        businessId,
        taxYear,
        employerName: body.employerName,
        payeReference: body.payeReference ?? null,
        taxCode: body.taxCode ?? null,
        dateStarted: toDate(body.dateStarted),
        dateEnded: toDate(body.dateEnded),
        grossPayPence: toPence(body.grossPayPence, "grossPayPence"),
        taxDeductedPence: toPence(body.taxDeductedPence, "taxDeductedPence"),
        nicDeductedPence: toPence(body.nicDeductedPence, "nicDeductedPence"),
        benefitsInKindPence: toPence(
          body.benefitsInKindPence,
          "benefitsInKindPence",
        ),
        expensesBenefitPence: toPence(
          body.expensesBenefitPence,
          "expensesBenefitPence",
        ),
        statutoryPaymentsPence: toPence(
          body.statutoryPaymentsPence,
          "statutoryPaymentsPence",
        ),
      },
    });

    return jsonOk(toEmploymentJson(record));
  } catch (e) {
    return handleApiError(e);
  }
}

// PUT /api/self-assessment/[taxYear]/employments — update employment record
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const session = await requireApiUser();
    void parseTaxYear((await params).taxYear); // validated but not needed for ownership check
    const businessId = await requireBusinessId(session.user.id);

    const body = await req.json();
    if (!body.id || typeof body.id !== "string") {
      return jsonError("id is required", 400);
    }

    const existing = await db.employmentIncome.findUnique({
      where: { id: body.id },
    });
    if (!existing || existing.businessId !== businessId) {
      return jsonError("Record not found", 404);
    }

    const data: Record<string, unknown> = {};

    if (body.employerName !== undefined) data.employerName = body.employerName;
    if (body.payeReference !== undefined) data.payeReference = body.payeReference ?? null;
    if (body.taxCode !== undefined) data.taxCode = body.taxCode ?? null;
    if (body.dateStarted !== undefined) data.dateStarted = toDate(body.dateStarted);
    if (body.dateEnded !== undefined) data.dateEnded = toDate(body.dateEnded);
    if (body.grossPayPence !== undefined)
      data.grossPayPence = toPence(body.grossPayPence, "grossPayPence");
    if (body.taxDeductedPence !== undefined)
      data.taxDeductedPence = toPence(body.taxDeductedPence, "taxDeductedPence");
    if (body.nicDeductedPence !== undefined)
      data.nicDeductedPence = toPence(body.nicDeductedPence, "nicDeductedPence");
    if (body.benefitsInKindPence !== undefined)
      data.benefitsInKindPence = toPence(
        body.benefitsInKindPence,
        "benefitsInKindPence",
      );
    if (body.expensesBenefitPence !== undefined)
      data.expensesBenefitPence = toPence(
        body.expensesBenefitPence,
        "expensesBenefitPence",
      );
    if (body.statutoryPaymentsPence !== undefined)
      data.statutoryPaymentsPence = toPence(
        body.statutoryPaymentsPence,
        "statutoryPaymentsPence",
      );

    const record = await db.employmentIncome.update({
      where: { id: body.id },
      data,
    });

    return jsonOk(toEmploymentJson(record));
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/self-assessment/[taxYear]/employments — delete employment record
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const session = await requireApiUser();
    void parseTaxYear((await params).taxYear); // validated but not needed for ownership check
    const businessId = await requireBusinessId(session.user.id);

    const body = await req.json();
    if (!body.id || typeof body.id !== "string") {
      return jsonError("id is required", 400);
    }

    const existing = await db.employmentIncome.findUnique({
      where: { id: body.id },
    });
    if (!existing || existing.businessId !== businessId) {
      return jsonError("Record not found", 404);
    }

    await db.employmentIncome.delete({ where: { id: body.id } });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
