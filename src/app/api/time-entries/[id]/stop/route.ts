import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { stopTimeEntry } from "@/server/time-tracking";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { timeEntryStopSchema } from "@/lib/validators";

// POST /api/time-entries/[id]/stop
export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "time-entries:update");

    const { id } = await params;
    const body = await readJson(_req);
    const parsed = timeEntryStopSchema.safeParse(body);
    if (!parsed.success) {
      return handleApiError(parsed.error);
    }

    const entry = await stopTimeEntry(orgCtx.businessId, id, orgCtx.session.user.id, parsed.data);
    return jsonOk(entry);
  } catch (e) {
    return handleApiError(e);
  }
}
