import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { setActiveTeam } from "@/server/teams";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";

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

    const body = await readJson(req);
    const teamId = body?.teamId ?? null;

    if (teamId !== null && typeof teamId !== "string") {
      return jsonError("teamId must be a string or null", 400);
    }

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
