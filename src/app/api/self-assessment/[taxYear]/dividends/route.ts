import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { db } from "@/server/db";
import { parseTaxYear, toPence, toDate } from "@/server/tax-helpers";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const moneyValue = z.union([z.number(), z.string()]).optional();
const dateString = z.string().nullable().optional();

const CreateDividendSchema = z.object({
  companyName: z.string().min(1),
  shareClass: z.string().nullable().optional(),
  amountPence: moneyValue,
  taxCreditPence: moneyValue,
  paymentDate: dateString,
});

const UpdateDividendSchema = z.object({
  id: z.string().min(1),
  companyName: z.string().optional(),
  shareClass: z.string().nullable().optional(),
  amountPence: moneyValue,
  taxCreditPence: moneyValue,
  paymentDate: dateString,
});

const IdSchema = z.object({ id: z.string().min(1) });

// GET /api/self-assessment/[taxYear]/dividends — list dividend records
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const { businessId } = orgCtx;
    const taxYear = parseTaxYear((await params).taxYear);

    const rows = await db.dividendIncome.findMany({
      where: { businessId, taxYear },
      orderBy: { paymentDate: "asc" },
    });

    return jsonOk(rows.map((r) => ({
      id: r.id,
      companyName: r.companyName,
      shareClass: r.shareClass,
      amountPence: Number(r.amountPence),
      taxCreditPence: Number(r.taxCreditPence),
      paymentDate: r.paymentDate?.toISOString() ?? null,
    })));
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/self-assessment/[taxYear]/dividends — create a dividend record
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
    const parsed = CreateDividendSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.companyName || typeof body.companyName !== "string") {
      return jsonError("companyName is required");
    }

    const row = await db.dividendIncome.create({
      data: {
        businessId,
        taxYear,
        companyName: body.companyName,
        shareClass: body.shareClass ?? null,
        amountPence: toPence(body.amountPence ?? 0, "amountPence"),
        taxCreditPence: toPence(body.taxCreditPence ?? 0, "taxCreditPence"),
        paymentDate: toDate(body.paymentDate),
      },
    });

    return jsonOk({
      id: row.id,
      companyName: row.companyName,
      shareClass: row.shareClass,
      amountPence: Number(row.amountPence),
      taxCreditPence: Number(row.taxCreditPence),
      paymentDate: row.paymentDate?.toISOString() ?? null,
    }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}

// PUT /api/self-assessment/[taxYear]/dividends — update a dividend record (body must include { id })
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
    const parsed = UpdateDividendSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.id || typeof body.id !== "string") {
      return jsonError("id is required in the request body");
    }

    const existing = await db.dividendIncome.findFirst({
      where: { id: body.id, businessId, taxYear },
    });

    if (!existing) {
      return jsonError("Dividend record not found", 404);
    }

    const row = await db.dividendIncome.update({
      where: { id: body.id, businessId },
      data: {
        ...(body.companyName !== undefined && { companyName: body.companyName }),
        ...(body.shareClass !== undefined && { shareClass: body.shareClass }),
        ...(body.amountPence !== undefined && { amountPence: toPence(body.amountPence, "amountPence") }),
        ...(body.taxCreditPence !== undefined && { taxCreditPence: toPence(body.taxCreditPence, "taxCreditPence") }),
        ...(body.paymentDate !== undefined && { paymentDate: toDate(body.paymentDate) }),
      },
    });

    return jsonOk({
      id: row.id,
      companyName: row.companyName,
      shareClass: row.shareClass,
      amountPence: Number(row.amountPence),
      taxCreditPence: Number(row.taxCreditPence),
      paymentDate: row.paymentDate?.toISOString() ?? null,
    });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/self-assessment/[taxYear]/dividends — delete a dividend record (body must include { id })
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

    const existing = await db.dividendIncome.findFirst({
      where: { id: body.id, businessId, taxYear },
    });

    if (!existing) {
      return jsonError("Dividend record not found", 404);
    }

    await db.dividendIncome.delete({ where: { id: body.id, businessId } });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
