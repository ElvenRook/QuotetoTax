import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { db } from "@/server/db";
import {
  parseTaxYear,
  toPence,
  bigintToNumber,
} from "@/server/tax-helpers";

const VALID_ACCOUNT_TYPES = ["TAXED_UK", "UNTAXED_UK", "UNTAXED_FOREIGN"] as const;

function toSavingsJson(record: {
  id: string;
  businessId: string;
  taxYear: number;
  sourceName: string;
  accountType: string;
  grossAmountPence: bigint;
  taxDeductedPence: bigint;
  createdAt: Date;
  updatedAt: Date;
}) {
  return bigintToNumber(record, "grossAmountPence", "taxDeductedPence");
}

// GET /api/self-assessment/[taxYear]/savings — list savings records
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const { businessId } = orgCtx;
    const taxYear = parseTaxYear((await params).taxYear);

    const records = await db.savingsIncome.findMany({
      where: { businessId, taxYear },
      orderBy: { createdAt: "asc" },
    });

    return jsonOk(records.map(toSavingsJson));
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/self-assessment/[taxYear]/savings — create savings record
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:create");
    const { businessId } = orgCtx;
    const taxYear = parseTaxYear((await params).taxYear);

    const body = await req.json();
    if (!body.sourceName || typeof body.sourceName !== "string") {
      return jsonError("sourceName is required", 400);
    }

    const accountType =
      typeof body.accountType === "string" &&
      VALID_ACCOUNT_TYPES.includes(body.accountType)
        ? body.accountType
        : "TAXED_UK";

    const record = await db.savingsIncome.create({
      data: {
        businessId,
        taxYear,
        sourceName: body.sourceName,
        accountType,
        grossAmountPence: toPence(body.grossAmountPence, "grossAmountPence"),
        taxDeductedPence: toPence(body.taxDeductedPence, "taxDeductedPence"),
      },
    });

    return jsonOk(toSavingsJson(record));
  } catch (e) {
    return handleApiError(e);
  }
}

// PUT /api/self-assessment/[taxYear]/savings — update savings record
export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:create");
    const { businessId } = orgCtx;
    void parseTaxYear((await params).taxYear);

    const body = await req.json();
    if (!body.id || typeof body.id !== "string") {
      return jsonError("id is required", 400);
    }

    const existing = await db.savingsIncome.findUnique({
      where: { id: body.id },
    });
    if (!existing || existing.businessId !== businessId) {
      return jsonError("Record not found", 404);
    }

    const data: Record<string, unknown> = {};

    if (body.sourceName !== undefined) data.sourceName = body.sourceName;
    if (body.accountType !== undefined) {
      if (
        typeof body.accountType === "string" &&
        VALID_ACCOUNT_TYPES.includes(body.accountType)
      ) {
        data.accountType = body.accountType;
      }
    }
    if (body.grossAmountPence !== undefined)
      data.grossAmountPence = toPence(body.grossAmountPence, "grossAmountPence");
    if (body.taxDeductedPence !== undefined)
      data.taxDeductedPence = toPence(body.taxDeductedPence, "taxDeductedPence");

    const record = await db.savingsIncome.update({
      where: { id: body.id },
      data,
    });

    return jsonOk(toSavingsJson(record));
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/self-assessment/[taxYear]/savings — delete savings record
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:create");
    const { businessId } = orgCtx;
    void parseTaxYear((await params).taxYear);

    const body = await req.json();
    if (!body.id || typeof body.id !== "string") {
      return jsonError("id is required", 400);
    }

    const existing = await db.savingsIncome.findUnique({
      where: { id: body.id },
    });
    if (!existing || existing.businessId !== businessId) {
      return jsonError("Record not found", 404);
    }

    await db.savingsIncome.delete({ where: { id: body.id } });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
