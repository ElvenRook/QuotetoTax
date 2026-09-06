import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { deleteCustomField } from "@/server/clients";
import { requireBusinessId } from "@/server/business-id";

// DELETE /api/clients/custom-fields/[id]
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const field = await deleteCustomField(session.user.id, id);
    const businessId = await requireBusinessId(session.user.id);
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