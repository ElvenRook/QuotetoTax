import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { db } from "@/server/db";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

const TaxIdentitySchema = z.object({
  utrNumber: z.string().nullable().optional(),
  nin: z.string().nullable().optional(),
  dateOfBirth: z.string().nullable().optional(),
  businessDescription: z.string().nullable().optional(),
  businessStartDate: z.string().nullable().optional(),
  businessCessationDate: z.string().nullable().optional(),
});

function parseDate(raw: unknown): Date | null {
  if (raw === null || raw === undefined) return null;
  const str = String(raw).trim();
  if (!str) return null;
  // Handle DD/MM/YYYY format
  const dmy = str.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (dmy) {
    const [, dd, mm, yyyy] = dmy;
    const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
    return Number.isFinite(d.getTime()) ? d : null;
  }
  // Handle YYYY-MM-DD (date input) or ISO strings — parse as local midnight
  const iso = str.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (iso) {
    const [, yyyy, mm, dd] = iso;
    const d = new Date(Number(yyyy), Number(mm) - 1, Number(dd));
    return Number.isFinite(d.getTime()) ? d : null;
  }
  const d = new Date(str);
  return Number.isFinite(d.getTime()) ? d : null;
}

// GET /api/self-assessment/[taxYear]/tax-identity — load tax identity for the current business
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");
    const { businessId } = orgCtx;
    await params;

    const settings = await db.businessSettings.findUnique({
      where: { businessId },
      select: {
        utrNumber: true,
        nin: true,
        dateOfBirth: true,
        businessDescription: true,
        businessStartDate: true,
        businessCessationDate: true,
      },
    });

    return jsonOk({
      utrNumber: settings?.utrNumber ?? null,
      nin: settings?.nin ?? null,
      dateOfBirth: settings?.dateOfBirth?.toISOString() ?? null,
      businessDescription: settings?.businessDescription ?? null,
      businessStartDate: settings?.businessStartDate?.toISOString() ?? null,
      businessCessationDate: settings?.businessCessationDate?.toISOString() ?? null,
    });
  } catch (e) {
    return handleApiError(e);
  }
}

// PUT /api/self-assessment/[taxYear]/tax-identity — update tax identity fields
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
    await params;

    const body = await req.json();
    const parsed = TaxIdentitySchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const update: Record<string, unknown> = {};

    if ("utrNumber" in body) {
      update.utrNumber = body.utrNumber === null ? null : String(body.utrNumber).trim() || null;
    }
    if ("nin" in body) {
      update.nin = body.nin === null ? null : String(body.nin).trim() || null;
    }
    if ("dateOfBirth" in body) {
      const d = parseDate(body.dateOfBirth);
      if (body.dateOfBirth !== null && body.dateOfBirth !== "" && d === null) {
        return jsonError("Invalid date of birth", 400);
      }
      update.dateOfBirth = d;
    }
    if ("businessDescription" in body) {
      update.businessDescription =
        body.businessDescription === null ? null : String(body.businessDescription).trim() || null;
    }
    if ("businessStartDate" in body) {
      const d = parseDate(body.businessStartDate);
      if (body.businessStartDate !== null && body.businessStartDate !== "" && d === null) {
        return jsonError("Invalid business start date", 400);
      }
      update.businessStartDate = d;
    }
    if ("businessCessationDate" in body) {
      const d = parseDate(body.businessCessationDate);
      if (body.businessCessationDate !== null && body.businessCessationDate !== "" && d === null) {
        return jsonError("Invalid cessation date", 400);
      }
      update.businessCessationDate = d;
    }

    if (Object.keys(update).length === 0) {
      return jsonError("No fields to update", 400);
    }

    const settings = await db.businessSettings.upsert({
      where: { businessId },
      create: { businessId, ...update },
      update,
      select: {
        utrNumber: true,
        nin: true,
        dateOfBirth: true,
        businessDescription: true,
        businessStartDate: true,
        businessCessationDate: true,
      },
    });

    return jsonOk({
      utrNumber: settings.utrNumber ?? null,
      nin: settings.nin ?? null,
      dateOfBirth: settings.dateOfBirth?.toISOString() ?? null,
      businessDescription: settings.businessDescription ?? null,
      businessStartDate: settings.businessStartDate?.toISOString() ?? null,
      businessCessationDate: settings.businessCessationDate?.toISOString() ?? null,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
