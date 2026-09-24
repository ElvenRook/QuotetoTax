import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getAssetForOwner, updateAsset, retireAsset } from "@/server/assets";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { z } from "zod";
import { rateLimitHeaders } from "@/server/rate-limit";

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
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "asset:read");
    const { id } = await params;
    const asset = await getAssetForOwner(session.user.id, businessId, id);
    return jsonOk({ asset });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/assets/[id]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "asset:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;

    const body = await readJson(req);
    const parsed = updateAssetSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const data = parsed.data;
    const asset = await updateAsset(session.user.id, businessId, id, {
      name: data.name,
      description: data.description,
      purchaseDate: data.purchaseDate !== undefined ? (data.purchaseDate ? new Date(data.purchaseDate) : null) : undefined,
      purchaseCostPence: data.purchaseCostPence,
      depreciationMethod: data.depreciationMethod,
      usefulLifeMonths: data.usefulLifeMonths,
    });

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
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "asset:delete");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;

    const asset = await retireAsset(session.user.id, businessId, id);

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
