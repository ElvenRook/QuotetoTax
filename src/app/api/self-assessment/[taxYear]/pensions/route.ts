import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { db } from "@/server/db";
import { parseTaxYear, toPence, toBool } from "@/server/tax-helpers";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const VALID_SCHEME_TYPES = ["RELIEF_AT_SOURCE", "NET_PAY", "RETIREMENT_ANNUITY", "OVERSEAS"] as const;

const moneyValue = z.union([z.number(), z.string()]).optional();
const boolValue = z.union([z.boolean(), z.string()]).optional();

const CreatePensionSchema = z.object({
  providerName: z.string().min(1),
  schemeType: z.string().optional(),
  grossAmountPence: moneyValue,
  isOneOff: boolValue,
});

const UpdatePensionSchema = z.object({
  id: z.string().min(1),
  providerName: z.string().optional(),
  schemeType: z.string().optional(),
  grossAmountPence: moneyValue,
  isOneOff: boolValue,
});

const IdSchema = z.object({ id: z.string().min(1) });

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const { businessId } = orgCtx;
    const taxYear = parseTaxYear((await params).taxYear);

    const rows = await db.pensionContribution.findMany({
      where: { businessId, taxYear },
      orderBy: { createdAt: "asc" },
    });

    return jsonOk(rows.map((r) => ({
      id: r.id,
      providerName: r.providerName,
      schemeType: r.schemeType,
      grossAmountPence: Number(r.grossAmountPence),
      isOneOff: r.isOneOff,
    })));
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
    const parsed = CreatePensionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.providerName || typeof body.providerName !== "string") {
      return jsonError("providerName is required");
    }

    const schemeType = body.schemeType ?? "RELIEF_AT_SOURCE";
    if (!VALID_SCHEME_TYPES.includes(schemeType)) {
      return jsonError(`schemeType must be one of: ${VALID_SCHEME_TYPES.join(", ")}`, 400);
    }

    const row = await db.pensionContribution.create({
      data: {
        businessId,
        taxYear,
        providerName: body.providerName,
        schemeType,
        grossAmountPence: toPence(body.grossAmountPence ?? 0, "grossAmountPence"),
        isOneOff: toBool(body.isOneOff),
      },
    });

    return jsonOk({
      id: row.id,
      providerName: row.providerName,
      schemeType: row.schemeType,
      grossAmountPence: Number(row.grossAmountPence),
      isOneOff: row.isOneOff,
    }, 201);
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
    const parsed = UpdatePensionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.id || typeof body.id !== "string") {
      return jsonError("id is required in the request body");
    }

    const existing = await db.pensionContribution.findFirst({
      where: { id: body.id, businessId, taxYear },
    });

    if (!existing) {
      return jsonError("Pension contribution not found", 404);
    }

    if (body.schemeType !== undefined && !VALID_SCHEME_TYPES.includes(body.schemeType)) {
      return jsonError(`schemeType must be one of: ${VALID_SCHEME_TYPES.join(", ")}`, 400);
    }

    const row = await db.pensionContribution.update({
      where: { id: body.id, businessId },
      data: {
        ...(body.providerName !== undefined && { providerName: body.providerName }),
        ...(body.schemeType !== undefined && { schemeType: body.schemeType }),
        ...(body.grossAmountPence !== undefined && { grossAmountPence: toPence(body.grossAmountPence, "grossAmountPence") }),
        ...(body.isOneOff !== undefined && { isOneOff: toBool(body.isOneOff) }),
      },
    });

    return jsonOk({
      id: row.id,
      providerName: row.providerName,
      schemeType: row.schemeType,
      grossAmountPence: Number(row.grossAmountPence),
      isOneOff: row.isOneOff,
    });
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

    const existing = await db.pensionContribution.findFirst({
      where: { id: body.id, businessId, taxYear },
    });

    if (!existing) {
      return jsonError("Pension contribution not found", 404);
    }

    await db.pensionContribution.delete({ where: { id: body.id, businessId } });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
