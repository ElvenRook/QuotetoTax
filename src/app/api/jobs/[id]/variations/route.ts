import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createVariation, listVariations } from "@/server/variations";
import { variationCreateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// GET /api/jobs/[id]/variations
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:read");
    const { id } = await params;
    const variations = await listVariations(businessId, id);
    return jsonOk({ variations });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/jobs/[id]/variations — raise a variation (DRAFT)
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;

    const body = await readJson(req);
    const parsed = variationCreateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the variation details", 400, parsed.error.flatten().fieldErrors);
    }

    const variation = await createVariation(businessId, id, session.user.id, parsed.data);
    await writeAudit({
      action: "job.variation_create",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, variationId: variation.id, amountPence: variation.amountPence },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ variation }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
