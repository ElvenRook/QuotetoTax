import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { db } from "@/server/db";
import { requireBusinessId } from "@/server/tax-helpers";

// GET /api/self-assessment/[taxYear]/tax-identity — load tax identity for the current business
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ taxYear: string }> },
) {
  try {
    const session = await requireApiUser();
    await params; // validate route param exists
    const businessId = await requireBusinessId(session.user.id);

    const settings = await db.businessSettings.findUnique({
      where: { businessId },
      select: {
        utrNumber: true,
        nin: true,
        dateOfBirth: true,
        businessDescription: true,
      },
    });

    return jsonOk({
      utrNumber: settings?.utrNumber ?? null,
      nin: settings?.nin ?? null,
      dateOfBirth: settings?.dateOfBirth?.toISOString() ?? null,
      businessDescription: settings?.businessDescription ?? null,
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
    const session = await requireApiUser();
    await params;
    const businessId = await requireBusinessId(session.user.id);

    const body = await req.json();

    const update: Record<string, unknown> = {};

    if ("utrNumber" in body) {
      update.utrNumber = body.utrNumber === null ? null : String(body.utrNumber).trim() || null;
    }
    if ("nin" in body) {
      update.nin = body.nin === null ? null : String(body.nin).trim() || null;
    }
    if ("dateOfBirth" in body) {
      if (body.dateOfBirth === null) {
        update.dateOfBirth = null;
      } else {
        const dateVal = new Date(String(body.dateOfBirth));
        if (!Number.isFinite(dateVal.getTime())) {
          return jsonError("Invalid date", 400);
        }
        update.dateOfBirth = dateVal;
      }
    }
    if ("businessDescription" in body) {
      update.businessDescription =
        body.businessDescription === null ? null : String(body.businessDescription).trim() || null;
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
      },
    });

    return jsonOk({
      utrNumber: settings.utrNumber ?? null,
      nin: settings.nin ?? null,
      dateOfBirth: settings.dateOfBirth?.toISOString() ?? null,
      businessDescription: settings.businessDescription ?? null,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
