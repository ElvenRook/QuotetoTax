import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { db } from "@/server/db";
import { parseTaxYear, toPence } from "@/server/tax-helpers";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const ALLOWANCE_TYPES = [
  "AIA",
  "WDA_18",
  "WDA_6",
  "ZERO_EMISSION_VEHICLE",
  "ZERO_EMISSION_CAR",
  "STRUCTURES",
  "FIRST_YEAR",
] as const;

type AllowanceType = (typeof ALLOWANCE_TYPES)[number];

function isAllowanceType(v: unknown): v is AllowanceType {
  return typeof v === "string" && (ALLOWANCE_TYPES as readonly string[]).includes(v);
}

const moneyValue = z.union([z.number(), z.string()]).optional();

const CreateClaimSchema = z.object({
  assetName: z.string().min(1),
  allowanceType: z.string().optional(),
  originalCostPence: moneyValue,
  poolValuePence: moneyValue,
  claimAmountPence: moneyValue,
});

const UpdateClaimSchema = z.object({
  id: z.string().min(1),
  assetName: z.string().optional(),
  allowanceType: z.string().optional(),
  originalCostPence: moneyValue,
  poolValuePence: moneyValue,
  claimAmountPence: moneyValue,
});

const IdSchema = z.object({ id: z.string().min(1) });

function toRow(r: {
  id: string;
  assetName: string;
  allowanceType: string;
  originalCostPence: bigint;
  poolValuePence: bigint;
  claimAmountPence: bigint;
}) {
  return {
    id: r.id,
    assetName: r.assetName,
    allowanceType: r.allowanceType,
    originalCostPence: Number(r.originalCostPence),
    poolValuePence: Number(r.poolValuePence),
    claimAmountPence: Number(r.claimAmountPence),
  };
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const { businessId } = orgCtx;
    const taxYear = parseTaxYear((await params).taxYear);

    const rows = await db.capitalAllowanceClaim.findMany({
      where: { businessId, taxYear },
      orderBy: { createdAt: "asc" },
    });

    return jsonOk(rows.map(toRow));
  } catch (e) {
    return handleApiError(e);
  }
}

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
    const parsed = CreateClaimSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.assetName || typeof body.assetName !== "string") {
      return jsonError("assetName is required");
    }

    const allowanceType = isAllowanceType(body.allowanceType) ? body.allowanceType : "AIA";

    const row = await db.capitalAllowanceClaim.create({
      data: {
        businessId,
        taxYear,
        assetName: body.assetName,
        allowanceType,
        originalCostPence: toPence(body.originalCostPence ?? 0, "originalCostPence"),
        poolValuePence: toPence(body.poolValuePence ?? 0, "poolValuePence"),
        claimAmountPence: toPence(body.claimAmountPence ?? 0, "claimAmountPence"),
      },
    });

    return jsonOk(toRow(row), 201);
  } catch (e) {
    return handleApiError(e);
  }
}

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
    const parsed = UpdateClaimSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.id || typeof body.id !== "string") {
      return jsonError("id is required in the request body");
    }

    const existing = await db.capitalAllowanceClaim.findFirst({
      where: { id: body.id, businessId, taxYear },
    });

    if (!existing) {
      return jsonError("Capital allowance claim not found", 404);
    }

    const row = await db.capitalAllowanceClaim.update({
      where: { id: body.id, businessId },
      data: {
        ...(body.assetName !== undefined && { assetName: body.assetName }),
        ...(body.allowanceType !== undefined &&
          isAllowanceType(body.allowanceType) && { allowanceType: body.allowanceType }),
        ...(body.originalCostPence !== undefined && { originalCostPence: toPence(body.originalCostPence, "originalCostPence") }),
        ...(body.poolValuePence !== undefined && { poolValuePence: toPence(body.poolValuePence, "poolValuePence") }),
        ...(body.claimAmountPence !== undefined && { claimAmountPence: toPence(body.claimAmountPence, "claimAmountPence") }),
      },
    });

    return jsonOk(toRow(row));
  } catch (e) {
    return handleApiError(e);
  }
}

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

    const existing = await db.capitalAllowanceClaim.findFirst({
      where: { id: body.id, businessId, taxYear },
    });

    if (!existing) {
      return jsonError("Capital allowance claim not found", 404);
    }

    await db.capitalAllowanceClaim.delete({ where: { id: body.id, businessId } });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
