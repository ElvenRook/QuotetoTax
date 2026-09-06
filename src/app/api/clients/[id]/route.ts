import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/server/session";
import { getClientForOwner, updateClient, softDeleteClient, listCustomFields } from "@/server/clients";
import { requireBusinessId } from "@/server/business-id";
import { clientUpdateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

const updateSchema = clientUpdateSchema.extend({
  customValues: z.record(z.string().max(100), z.string().max(4000)).optional(),
});

/** Reject customValues keys that don't belong to this business's fields. */
async function customFieldKeysAreValid(ownerId: string, customValues: Record<string, string> | undefined): Promise<boolean> {
  if (!customValues) return true;
  if (Object.keys(customValues).length === 0) return true; // clearing is fine
  const fields = await listCustomFields(ownerId);
  const allowed = new Set(fields.map((f) => f.id));
  return Object.keys(customValues).every((k) => allowed.has(k));
}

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
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the client details", 400, parsed.error.flatten().fieldErrors);
    }
    if (!(await customFieldKeysAreValid(session.user.id, parsed.data.customValues))) {
      return jsonError("Unknown custom field", 400);
    }
    const client = await updateClient(session.user.id, id, parsed.data);
    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "client.update",
      userId: session.user.id,
      businessId,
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
    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "client.delete",
      userId: session.user.id,
      businessId,
      metadata: { clientId: id },
    });
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}