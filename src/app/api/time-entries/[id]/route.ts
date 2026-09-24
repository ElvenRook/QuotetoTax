import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { deleteTimeEntry, getTimeEntry, updateTimeEntry } from "@/server/time-tracking";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { timeEntryPatchSchema } from "@/lib/validators";
import { broadcast } from "@/server/broadcast";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/time-entries/[id]
export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "time-entries:read");

    const { id } = await params;
    const entry = await getTimeEntry(orgCtx.businessId, id);
    return jsonOk(entry);
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/time-entries/[id]
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "time-entries:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const { id } = await params;
    const body = await readJson(req);
    const parsed = timeEntryPatchSchema.safeParse(body);
    if (!parsed.success) {
      return handleApiError(parsed.error);
    }

    const entry = await updateTimeEntry(orgCtx.businessId, id, orgCtx.session.user.id, parsed.data);
    broadcast(orgCtx.businessId, { type: "data-changed", domain: "time-entries", id: entry.id });
    return jsonOk(entry);
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/time-entries/[id]
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "time-entries:delete");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const { id } = await params;
    await deleteTimeEntry(orgCtx.businessId, id, orgCtx.session.user.id);
    broadcast(orgCtx.businessId, { type: "data-changed", domain: "time-entries", id });
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
