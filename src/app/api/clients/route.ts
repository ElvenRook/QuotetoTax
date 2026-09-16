import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listClients, createClient, listCustomFields } from "@/server/clients";
import { clientSchema } from "@/lib/validators";
import { intParam } from "@/lib/query";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

const createSchema = clientSchema.extend({
  customValues: z.record(z.string().max(100), z.string().max(4000)).optional(),
});

/** Reject customValues keys that don't belong to this business's fields. */
async function customFieldKeysAreValid(businessId: string, customValues: Record<string, string> | undefined): Promise<boolean> {
  if (!customValues || Object.keys(customValues).length === 0) return true;
  const fields = await listCustomFields(businessId);
  const allowed = new Set(fields.map((f) => f.id));
  return Object.keys(customValues).every((k) => allowed.has(k));
}

// GET /api/clients?q=&take=&skip=
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session: _session, businessId, orgId: _orgId } = orgCtx;
    authorizeOrg(orgCtx, "client:read");
    const url = new URL(req.url);
    const q = url.searchParams.get("q") ?? "";
    const take = intParam(url.searchParams.get("take"), 50);
    const skip = intParam(url.searchParams.get("skip"), 0);
    // When a team is active, filter clients assigned to that team
    const teamId = orgCtx.activeTeamId ?? undefined;
    const result = await listClients(businessId, { q, take, skip, teamId });
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/clients
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId, orgId } = orgCtx;
    authorizeOrg(orgCtx, "client:create");
    const limited = rateLimitHeaders(`create-client:${getClientIp(req)}`, { limit: 30, windowMs: 60_000 });
    if (limited) return limited;
    const body = await readJson(req);
    const parsed = createSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the client details", 400, parsed.error.flatten().fieldErrors);
    }
    const ok = await customFieldKeysAreValid(businessId, parsed.data.customValues);
    if (!ok) return jsonError("Unknown custom field", 400);
    const customValues =
      parsed.data.customValues && Object.keys(parsed.data.customValues).length > 0 ? parsed.data.customValues : undefined;
    const client = await createClient(businessId, orgId, { ...parsed.data, customValues });
    await writeAudit({
      action: "client.create",
      userId: session.user.id,
      businessId,
      metadata: { clientId: client.id },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "clients", id: client.id });
    return jsonOk({ client }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}