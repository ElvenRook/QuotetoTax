import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { createJobNote, listJobActivity } from "@/server/job-tasks";
import { jobNoteSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// GET /api/jobs/[id]/activity?limit=
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:read");
    const { id } = await params;
    const url = new URL(req.url);
    const limitRaw = url.searchParams.get("limit");
    const limit = limitRaw ? Number.parseInt(limitRaw, 10) : undefined;
    const activity = await listJobActivity(businessId, id, {
      limit: Number.isFinite(limit) ? limit : undefined,
    });
    return jsonOk({ activity });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/jobs/[id]/activity — add a note
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);
    const parsed = jobNoteSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the note", 400, parsed.error.flatten().fieldErrors);
    }
    const note = await createJobNote(businessId, id, session.user.id, parsed.data.body);
    await writeAudit({
      action: "job.note",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, activityId: note.id },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ note }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
