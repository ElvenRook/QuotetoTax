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

const CreateGiftAidSchema = z.object({
  charityName: z.string().min(1),
  amountPence: moneyValue,
  donationDate: dateString,
});

const UpdateGiftAidSchema = z.object({
  id: z.string().min(1),
  charityName: z.string().optional(),
  amountPence: moneyValue,
  donationDate: dateString,
});

const IdSchema = z.object({ id: z.string().min(1) });

export async function GET(
  req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const { businessId } = orgCtx;
    const taxYear = parseTaxYear((await params).taxYear);

    const rows = await db.giftAidDonation.findMany({
      where: { businessId, taxYear },
      orderBy: { donationDate: "asc" },
    });

    return jsonOk(rows.map((r) => ({
      id: r.id,
      charityName: r.charityName,
      amountPence: Number(r.amountPence),
      donationDate: r.donationDate?.toISOString() ?? null,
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
    const parsed = CreateGiftAidSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.charityName || typeof body.charityName !== "string") {
      return jsonError("charityName is required");
    }

    const row = await db.giftAidDonation.create({
      data: {
        businessId,
        taxYear,
        charityName: body.charityName,
        amountPence: toPence(body.amountPence ?? 0, "amountPence"),
        donationDate: toDate(body.donationDate),
      },
    });

    return jsonOk({
      id: row.id,
      charityName: row.charityName,
      amountPence: Number(row.amountPence),
      donationDate: row.donationDate?.toISOString() ?? null,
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
    const parsed = UpdateGiftAidSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    if (!body.id || typeof body.id !== "string") {
      return jsonError("id is required in the request body");
    }

    const existing = await db.giftAidDonation.findFirst({
      where: { id: body.id, businessId, taxYear },
    });

    if (!existing) {
      return jsonError("Gift Aid donation not found", 404);
    }

    const row = await db.giftAidDonation.update({
      where: { id: body.id, businessId },
      data: {
        ...(body.charityName !== undefined && { charityName: body.charityName }),
        ...(body.amountPence !== undefined && { amountPence: toPence(body.amountPence, "amountPence") }),
        ...(body.donationDate !== undefined && { donationDate: toDate(body.donationDate) }),
      },
    });

    return jsonOk({
      id: row.id,
      charityName: row.charityName,
      amountPence: Number(row.amountPence),
      donationDate: row.donationDate?.toISOString() ?? null,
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

    const existing = await db.giftAidDonation.findFirst({
      where: { id: body.id, businessId, taxYear },
    });

    if (!existing) {
      return jsonError("Gift Aid donation not found", 404);
    }

    await db.giftAidDonation.delete({ where: { id: body.id, businessId } });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
