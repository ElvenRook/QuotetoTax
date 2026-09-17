import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listAssets, createAsset } from "@/server/assets";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";
import { z } from "zod";

const createAssetSchema = z.object({
  name: z.string().min(1).max(200),
  description: z.string().max(2000).optional().nullable(),
  purchaseDate: z.string().optional().nullable(),
  purchaseCostPence: z.number().int().positive(),
  depreciationMethod: z.enum(["STRAIGHT_LINE", "REDUCING_BALANCE"]).optional(),
  usefulLifeMonths: z.number().int().positive().max(600).optional(),
});

// GET /api/assets?status=ACTIVE
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "asset:read");
    const url = new URL(req.url);
    const status = url.searchParams.get("status") ?? undefined;

    if (status && !["ACTIVE", "RETIRED", "DISPOSED"].includes(status)) {
      return jsonError("Invalid status filter", 400);
    }

    const assets = await listAssets(session.user.id, businessId, { status });
    return jsonOk({ assets });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/assets
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "asset:create");

    const bucketKey = `asset:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 30, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = createAssetSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const data = parsed.data;
    const asset = await createAsset(session.user.id, businessId, {
      name: data.name,
      description: data.description ?? undefined,
      purchaseDate: data.purchaseDate ? new Date(data.purchaseDate) : undefined,
      purchaseCostPence: data.purchaseCostPence,
      depreciationMethod: data.depreciationMethod,
      usefulLifeMonths: data.usefulLifeMonths,
    });

    await writeAudit({
      action: "asset.create",
      userId: session.user.id,
      businessId,
      metadata: { assetId: asset.id, name: asset.name },
      ip: getClientIp(req),
    });

    return jsonOk({ asset }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
