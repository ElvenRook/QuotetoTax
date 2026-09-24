import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { deleteCustomField } from "@/server/clients";
import { rateLimitHeaders } from "@/server/rate-limit";

// DELETE /api/clients/custom-fields/[id]
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "client:delete");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const field = await deleteCustomField(businessId, id);
    await writeAudit({
      action: "client.field.delete",
      userId: session.user.id,
      businessId,
      metadata: { fieldId: field.id, name: field.name },
      ip: getClientIp(_req),
    });
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}