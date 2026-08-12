import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getClientForOwner, updateClient, softDeleteClient } from "@/server/clients";
import { clientUpdateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// GET /api/clients/[id]
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const client = await getClientForOwner(session.user.id, id);
    return jsonOk({ client });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/clients/[id]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const body = await readJson(req);
    const parsed = clientUpdateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the client details", 400, parsed.error.flatten().fieldErrors);
    }
    const client = await updateClient(session.user.id, id, parsed.data);
    await writeAudit({
      action: "client.update",
      userId: session.user.id,
      metadata: { clientId: client.id },
      ip: getClientIp(req),
    });
    return jsonOk({ client });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/clients/[id] — soft delete (historical quotations are preserved)
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    await softDeleteClient(session.user.id, id);
    await writeAudit({
      action: "client.delete",
      userId: session.user.id,
      metadata: { clientId: id },
    });
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}