import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { deleteTimeEntry } from "@/server/time-tracking";
import { handleApiError, jsonOk } from "@/server/api-utils";

// DELETE /api/time-entries/[id]
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "time-entries:delete");

    const { id } = await params;
    await deleteTimeEntry(orgCtx.businessId, id, orgCtx.session.user.id);
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
