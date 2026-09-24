import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { db } from "@/server/db";
import { parseTaxYear, toPence, toDate } from "@/server/tax-helpers";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const VALID_CATEGORIES = ["RESIDENTIAL", "OTHER", "LISTED_SHARES", "UNLISTED_SHARES", "CRYPTO"] as const;

const moneyValue = z.union([z.number(), z.string()]).optional();
const dateString = z.string().nullable().optional();

const CreateGainSchema = z.object({
  assetDescription: z.string().min(1),
  category: z.string().optional(),
  acquisitionDate: dateString,
  acquisitionCostPence: moneyValue,
  disposalDate: dateString,
  disposalProceedsPence: moneyValue,
  allowableCostsPence: moneyValue,
});

const UpdateGainSchema = z.object({
  id: z.string().min(1),
  assetDescription: z.string().optional(),
  category: z.string().optional(),
  acquisitionDate: dateString,
  acquisitionCostPence: moneyValue,
  disposalDate: dateString,
  disposalProceedsPence: moneyValue,
  allowableCostsPence: moneyValue,
});

const IdSchema = z.object({ id: z.string().min(1) });

function serialize(row: {
  id: string;
  assetDescription: string;
  category: string;
  acquisitionDate: Date | null;
  acquisitionCostPence: bigint;
  disposalDate: Date | null;
  disposalProceedsPence: bigint;
  allowableCostsPence: bigint;
}) {
  return {
    id: row.id,
    assetDescription: row.assetDescription,
    category: row.category,
    acquisitionDate: row.acquisitionDate?.toISOString() ?? null,
    acquisitionCostPence: Number(row.acquisitionCostPence),
    disposalDate: row.disposalDate?.toISOString() ?? null,
    disposalProceedsPence: Number(row.disposalProceedsPence),
    allowableCostsPence: Number(row.allowableCostsPence),
  };
}

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const { businessId } = orgCtx;
    const taxYear = parseTaxYear((await params).taxYear);

    const rows = await db.capitalGain.findMany({
      where: { businessId, taxYear },
      orderBy: { createdAt: "asc" },
    });

    return jsonOk(rows.map(serialize));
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
    const parsed = CreateGainSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.assetDescription || typeof body.assetDescription !== "string") {
      return jsonError("assetDescription is required");
    }

    if (body.category && !VALID_CATEGORIES.includes(body.category)) {
      return jsonError(`category must be one of: ${VALID_CATEGORIES.join(", ")}`);
    }

    const row = await db.capitalGain.create({
      data: {
        businessId,
        taxYear,
        assetDescription: body.assetDescription,
        category: body.category ?? "OTHER",
        acquisitionDate: toDate(body.acquisitionDate),
        acquisitionCostPence: toPence(body.acquisitionCostPence, "acquisitionCostPence"),
        disposalDate: toDate(body.disposalDate),
        disposalProceedsPence: toPence(body.disposalProceedsPence, "disposalProceedsPence"),
        allowableCostsPence: toPence(body.allowableCostsPence, "allowableCostsPence"),
      },
    });

    return jsonOk(serialize(row), 201);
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
    const parsed = UpdateGainSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.id || typeof body.id !== "string") {
      return jsonError("id is required in the request body");
    }

    const existing = await db.capitalGain.findFirst({
      where: { id: body.id, businessId, taxYear },
    });

    if (!existing) {
      return jsonError("Capital gain not found", 404);
    }

    if (body.category && !VALID_CATEGORIES.includes(body.category)) {
      return jsonError(`category must be one of: ${VALID_CATEGORIES.join(", ")}`);
    }

    const row = await db.capitalGain.update({
      where: { id: body.id, businessId },
      data: {
        ...(body.assetDescription !== undefined && { assetDescription: body.assetDescription }),
        ...(body.category !== undefined && { category: body.category }),
        ...(body.acquisitionDate !== undefined && { acquisitionDate: toDate(body.acquisitionDate) }),
        ...(body.acquisitionCostPence !== undefined && { acquisitionCostPence: toPence(body.acquisitionCostPence, "acquisitionCostPence") }),
        ...(body.disposalDate !== undefined && { disposalDate: toDate(body.disposalDate) }),
        ...(body.disposalProceedsPence !== undefined && { disposalProceedsPence: toPence(body.disposalProceedsPence, "disposalProceedsPence") }),
        ...(body.allowableCostsPence !== undefined && { allowableCostsPence: toPence(body.allowableCostsPence, "allowableCostsPence") }),
      },
    });

    return jsonOk(serialize(row));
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

    const existing = await db.capitalGain.findFirst({
      where: { id: body.id, businessId, taxYear },
    });

    if (!existing) {
      return jsonError("Capital gain not found", 404);
    }

    await db.capitalGain.delete({ where: { id: body.id, businessId } });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
