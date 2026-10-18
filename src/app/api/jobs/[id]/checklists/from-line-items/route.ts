import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { spawnChecklistFromLineItems } from "@/server/job-tasks";
import { jobChecklistFromLineItemsSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// POST /api/jobs/[id]/checklists/from-line-items — spawn a checklist from the
// job's confirmed quotation line items (one task per item, sortOrder order).
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req).catch(() => ({}));
    const parsed = jobChecklistFromLineItemsSchema.safeParse(body ?? {});
    if (!parsed.success) {
      return jsonError("Please check the checklist details", 400, parsed.error.flatten().fieldErrors);
    }
    const tasks = await spawnChecklistFromLineItems(businessId, id, session.user.id, parsed.data.name);
    await writeAudit({
      action: "job.checklist_from_line_items",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, count: tasks.length },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ tasks }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
