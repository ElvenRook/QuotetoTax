import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getAssetForOwner, updateAsset, retireAsset } from "@/server/assets";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { requireBusinessId } from "@/server/business-id";
import { z } from "zod";

const updateAssetSchema = z.object({
  name: z.string().min(1).max(200).optional(),
  description: z.string().max(2000).optional().nullable(),
  purchaseDate: z.string().optional().nullable(),
  purchaseCostPence: z.number().int().positive().optional(),
  depreciationMethod: z.enum(["STRAIGHT_LINE", "REDUCING_BALANCE"]).optional(),
  usefulLifeMonths: z.number().int().positive().max(600).optional(),
});

// GET /api/assets/[id]
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const asset = await getAssetForOwner(session.user.id, id);
    return jsonOk({ asset });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/assets/[id]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const body = await readJson(req);
    const parsed = updateAssetSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const data = parsed.data;
    const asset = await updateAsset(session.user.id, id, {
      name: data.name,
      description: data.description,
      purchaseDate: data.purchaseDate !== undefined ? (data.purchaseDate ? new Date(data.purchaseDate) : null) : undefined,
      purchaseCostPence: data.purchaseCostPence,
      depreciationMethod: data.depreciationMethod,
      usefulLifeMonths: data.usefulLifeMonths,
    });

    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "asset.update",
      userId: session.user.id,
      businessId,
      metadata: { assetId: id },
      ip: getClientIp(req),
    });

    return jsonOk({ asset });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/assets/[id] — retire (soft-delete)
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const asset = await retireAsset(session.user.id, id);

    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "asset.retire",
      userId: session.user.id,
      businessId,
      metadata: { assetId: id },
    });

    return jsonOk({ asset });
  } catch (e) {
    return handleApiError(e);
  }
}
