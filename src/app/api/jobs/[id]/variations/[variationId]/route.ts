import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { deleteVariation, updateVariation } from "@/server/variations";
import { variationUpdateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// PATCH /api/jobs/[id]/variations/[variationId] — edit a DRAFT variation
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; variationId: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id, variationId } = await params;

    const body = await readJson(req);
    const parsed = variationUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the variation details", 400, parsed.error.flatten().fieldErrors);
    }
    if (Object.keys(parsed.data).length === 0) {
      return jsonError("Nothing to update", 400);
    }

    const variation = await updateVariation(businessId, variationId, parsed.data);
    await writeAudit({
      action: "job.variation_update",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, variationId },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ variation });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/jobs/[id]/variations/[variationId] — only pre-approval rows
export async function DELETE(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; variationId: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id, variationId } = await params;

    await deleteVariation(businessId, variationId);
    await writeAudit({
      action: "job.variation_delete",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, variationId },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
