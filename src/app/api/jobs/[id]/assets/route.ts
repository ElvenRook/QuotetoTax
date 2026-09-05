import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { listJobAssets, assignAssetToJob, listAvailableAssets } from "@/server/assets";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimit } from "@/server/rate-limit";
import { tenantId } from "@/server/quotations";
import { z } from "zod";

const assignSchema = z.object({
  assetId: z.string().min(1),
});

// GET /api/jobs/[id]/assets
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const [assigned, available] = await Promise.all([
      listJobAssets(session.user.id, id),
      listAvailableAssets(session.user.id, id),
    ]);
    return jsonOk({ assigned, available });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/jobs/[id]/assets — assign asset
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `job-asset:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 20, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await readJson(req);
    const parsed = assignSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const jobAsset = await assignAssetToJob(session.user.id, id, parsed.data.assetId);

    const businessId = await tenantId(session.user.id);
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
