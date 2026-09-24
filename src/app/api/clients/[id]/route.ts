import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getClientForOwner, updateClient, softDeleteClient, listCustomFields } from "@/server/clients";
import { clientUpdateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";
import { rateLimitHeaders } from "@/server/rate-limit";

const updateSchema = clientUpdateSchema.extend({
  customValues: z.record(z.string().max(100), z.string().max(4000)).optional(),
});

/** Reject customValues keys that don't belong to this business's fields. */
async function customFieldKeysAreValid(businessId: string, customValues: Record<string, string> | undefined): Promise<boolean> {
  if (!customValues) return true;
  if (Object.keys(customValues).length === 0) return true; // clearing is fine
  const fields = await listCustomFields(businessId);
  const allowed = new Set(fields.map((f) => f.id));
  return Object.keys(customValues).every((k) => allowed.has(k));
}

// GET /api/clients/[id]
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session: _session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "client:read");
    const { id } = await params;
    const client = await getClientForOwner(businessId, id);
    return jsonOk({ client });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/clients/[id]
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId, orgId: _orgId } = orgCtx;
    authorizeOrg(orgCtx, "client:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);
    const parsed = updateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the client details", 400, parsed.error.flatten().fieldErrors);
    }
    if (!(await customFieldKeysAreValid(businessId, parsed.data.customValues))) {
      return jsonError("Unknown custom field", 400);
    }
    const client = await updateClient(businessId, id, parsed.data);
    await writeAudit({
      action: "client.update",
      userId: session.user.id,
      businessId,
      metadata: { clientId: client.id },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "clients", id: client.id });
    return jsonOk({ client });
  } catch (e) {
    return handleApiError(e);
  }
}

// DELETE /api/clients/[id] — soft delete (historical quotations are preserved)
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "client:delete");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    await softDeleteClient(businessId, id);
    await writeAudit({
      action: "client.delete",
      userId: session.user.id,
      businessId,
      metadata: { clientId: id },
    });
    broadcast(businessId, { type: "data-changed", domain: "clients", id });
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}