import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { setClientTeams, getClientTeamIds } from "@/server/clients";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

const setTeamsSchema = z.object({
  teamIds: z.array(z.string()),
});

// GET /api/clients/[id]/teams — list team assignments for a client
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "client:read");
    const { id } = await params;
    const teamIds = await getClientTeamIds(id);
    return jsonOk({ teamIds });
  } catch (e) {
    return handleApiError(e);
  }
}

// PUT /api/clients/[id]/teams — replace all team assignments
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "client:update");
    const _rl = rateLimitHeaders(`mut:put:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);
    const parsed = setTeamsSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }
    await setClientTeams(orgCtx.businessId, orgCtx.orgId, id, parsed.data.teamIds);
    return jsonOk({ teamIds: parsed.data.teamIds });
  } catch (e) {
    return handleApiError(e);
  }
}
