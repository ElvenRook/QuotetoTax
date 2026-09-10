import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listJobAssets, assignAssetToJob, listAvailableAssets } from "@/server/assets";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";
import { z } from "zod";

const assignSchema = z.object({
  assetId: z.string().min(1),
});

// GET /api/jobs/[id]/assets
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "asset:read");
    const { id } = await params;
    const [assigned, available] = await Promise.all([
      listJobAssets(session.user.id, businessId, id),
      listAvailableAssets(session.user.id, businessId, id),
    ]);
    return jsonOk({ assigned, available });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/jobs/[id]/assets — assign asset
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const { id } = await params;

    const bucketKey = `job-asset:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = assignSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const jobAsset = await assignAssetToJob(session.user.id, businessId, id, parsed.data.assetId);

    await writeAudit({
      action: "job.asset.assign",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, assetId: parsed.data.assetId },
      ip: getClientIp(req),
    });

    return jsonOk({ jobAsset }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
