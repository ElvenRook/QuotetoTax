import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { db } from "@/server/db";
import { parseTaxYear, toPence, toBool } from "@/server/tax-helpers";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const VALID_PROPERTY_TYPES = ["FHL", "OTHER_UK", "FOREIGN"] as const;

const moneyValue = z.union([z.number(), z.string()]).optional();
const boolValue = z.union([z.boolean(), z.string()]).optional();

const PROPERTY_MONEY_FIELDS = {
  rentReceivedPence: moneyValue,
  premiumPence: moneyValue,
  reversePremiumPence: moneyValue,
  repairsPence: moneyValue,
  agentFeesPence: moneyValue,
  insurancePence: moneyValue,
  legalFeesPence: moneyValue,
  groundRentPence: moneyValue,
  mortgageInterestPence: moneyValue,
  otherExpensesPence: moneyValue,
  isJointlyLet: boolValue,
  rentARoomRelief: boolValue,
} as const;

const CreatePropertySchema = z.object({
  propertyAddress: z.string().min(1),
  propertyType: z.string().optional(),
  ...PROPERTY_MONEY_FIELDS,
});

const UpdatePropertySchema = z.object({
  id: z.string().min(1),
  propertyAddress: z.string().optional(),
  propertyType: z.string().optional(),
  ...PROPERTY_MONEY_FIELDS,
});

const IdSchema = z.object({ id: z.string().min(1) });

function toRow(r: {
  id: string;
  propertyAddress: string;
  propertyType: string;
  rentReceivedPence: bigint;
  premiumPence: bigint;
  reversePremiumPence: bigint;
  repairsPence: bigint;
  agentFeesPence: bigint;
  insurancePence: bigint;
  legalFeesPence: bigint;
  groundRentPence: bigint;
  mortgageInterestPence: bigint;
  otherExpensesPence: bigint;
  isJointlyLet: boolean;
  rentARoomRelief: boolean;
}) {
  return {
    id: r.id,
    propertyAddress: r.propertyAddress,
    propertyType: r.propertyType,
    rentReceivedPence: Number(r.rentReceivedPence),
    premiumPence: Number(r.premiumPence),
    reversePremiumPence: Number(r.reversePremiumPence),
    repairsPence: Number(r.repairsPence),
    agentFeesPence: Number(r.agentFeesPence),
    insurancePence: Number(r.insurancePence),
    legalFeesPence: Number(r.legalFeesPence),
    groundRentPence: Number(r.groundRentPence),
    mortgageInterestPence: Number(r.mortgageInterestPence),
    otherExpensesPence: Number(r.otherExpensesPence),
    isJointlyLet: r.isJointlyLet,
    rentARoomRelief: r.rentARoomRelief,
  };
}

// GET /api/self-assessment/[taxYear]/properties — list property records
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const { businessId } = orgCtx;
    const taxYear = parseTaxYear((await params).taxYear);

    const rows = await db.propertyIncome.findMany({
      where: { businessId, taxYear },
      orderBy: { createdAt: "asc" },
    });

    return jsonOk(rows.map(toRow));
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/self-assessment/[taxYear]/properties — create a property record
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:create");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { businessId } = orgCtx;
    const taxYear = parseTaxYear((await params).taxYear);
    const body = await req.json();
    const parsed = CreatePropertySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.propertyAddress || typeof body.propertyAddress !== "string") {
      return jsonError("propertyAddress is required");
    }

    const propertyType = VALID_PROPERTY_TYPES.includes(body.propertyType)
      ? body.propertyType
      : "OTHER_UK";

    const row = await db.propertyIncome.create({
      data: {
        businessId,
        taxYear,
        propertyAddress: body.propertyAddress,
        propertyType,
        rentReceivedPence: toPence(body.rentReceivedPence ?? 0, "rentReceivedPence"),
        premiumPence: toPence(body.premiumPence ?? 0, "premiumPence"),
        reversePremiumPence: toPence(body.reversePremiumPence ?? 0, "reversePremiumPence"),
        repairsPence: toPence(body.repairsPence ?? 0, "repairsPence"),
        agentFeesPence: toPence(body.agentFeesPence ?? 0, "agentFeesPence"),
        insurancePence: toPence(body.insurancePence ?? 0, "insurancePence"),
        legalFeesPence: toPence(body.legalFeesPence ?? 0, "legalFeesPence"),
        groundRentPence: toPence(body.groundRentPence ?? 0, "groundRentPence"),
        mortgageInterestPence: toPence(body.mortgageInterestPence ?? 0, "mortgageInterestPence"),
        otherExpensesPence: toPence(body.otherExpensesPence ?? 0, "otherExpensesPence"),
        isJointlyLet: toBool(body.isJointlyLet),
        rentARoomRelief: toBool(body.rentARoomRelief),
      },
    });

    return jsonOk(toRow(row), 201);
  } catch (e) {
    return handleApiError(e);
  }
}

// PUT /api/self-assessment/[taxYear]/properties — update a property record (body must include { id })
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
    const taxYear = parseTaxYear((await params).taxYear);
    const body = await req.json();
    const parsed = UpdatePropertySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.id || typeof body.id !== "string") {
      return jsonError("id is required in the request body");
    }

    const existing = await db.propertyIncome.findFirst({
      where: { id: body.id, businessId, taxYear },
    });

    if (!existing) {
      return jsonError("Property income record not found", 404);
    }

    const row = await db.propertyIncome.update({
      where: { id: body.id, businessId },
      data: {
        ...(body.propertyAddress !== undefined && { propertyAddress: body.propertyAddress }),
        ...(body.propertyType !== undefined && VALID_PROPERTY_TYPES.includes(body.propertyType) && { propertyType: body.propertyType }),
        ...(body.rentReceivedPence !== undefined && { rentReceivedPence: toPence(body.rentReceivedPence, "rentReceivedPence") }),
        ...(body.premiumPence !== undefined && { premiumPence: toPence(body.premiumPence, "premiumPence") }),
        ...(body.reversePremiumPence !== undefined && { reversePremiumPence: toPence(body.reversePremiumPence, "reversePremiumPence") }),
        ...(body.repairsPence !== undefined && { repairsPence: toPence(body.repairsPence, "repairsPence") }),
        ...(body.agentFeesPence !== undefined && { agentFeesPence: toPence(body.agentFeesPence, "agentFeesPence") }),
        ...(body.insurancePence !== undefined && { insurancePence: toPence(body.insurancePence, "insurancePence") }),
        ...(body.legalFeesPence !== undefined && { legalFeesPence: toPence(body.legalFeesPence, "legalFeesPence") }),
        ...(body.groundRentPence !== undefined && { groundRentPence: toPence(body.groundRentPence, "groundRentPence") }),
        ...(body.mortgageInterestPence !== undefined && { mortgageInterestPence: toPence(body.mortgageInterestPence, "mortgageInterestPence") }),
        ...(body.otherExpensesPence !== undefined && { otherExpensesPence: toPence(body.otherExpensesPence, "otherExpensesPence") }),
        ...(body.isJointlyLet !== undefined && { isJointlyLet: toBool(body.isJointlyLet) }),
        ...(body.rentARoomRelief !== undefined && { rentARoomRelief: toBool(body.rentARoomRelief) }),
      },
    });

    return jsonOk(toRow(row));
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/self-assessment/[taxYear]/properties — delete a property record
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:create");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { businessId } = orgCtx;
    const taxYear = parseTaxYear((await params).taxYear);
    const body = await req.json();
    const parsed = IdSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.id || typeof body.id !== "string") {
      return jsonError("id is required in the request body");
    }

    const existing = await db.propertyIncome.findFirst({
      where: { id: body.id, businessId, taxYear },
    });

    if (!existing) {
      return jsonError("Property income record not found", 404);
    }

    await db.propertyIncome.delete({ where: { id: body.id, businessId } });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
