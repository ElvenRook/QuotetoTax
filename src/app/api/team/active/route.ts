import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { setActiveTeam } from "@/server/teams";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";

const setActiveTeamSchema = z.object({
  teamId: z.string().nullable().optional(),
});

/**
 * POST /api/team/active — set the active team for the current session.
 *
 * Body: { teamId: string | null }
 *   - teamId: the team to switch to, or null for "All Teams"
 *
 * The team must belong to the user's active organization.
 */
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "team:read");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const body = await readJson(req);
    const parsed = setActiveTeamSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }
    const teamId = parsed.data.teamId ?? null;

    const resolved = await setActiveTeam(
      orgCtx.session.session.id,
      teamId,
      orgCtx.orgId,
    );

    return jsonOk({ activeTeamId: resolved });
  } catch (e) {
    return handleApiError(e);
  }
}
