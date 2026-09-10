import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getUserOrgTeams } from "@/server/teams";
import { handleApiError, jsonOk } from "@/server/api-utils";

/**
 * GET /api/team/teams — list teams the current user belongs to
 * within their active organization, plus the activeTeamId.
 */
export async function GET() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "team:read");

    const teams = await getUserOrgTeams(orgCtx.session.user.id, orgCtx.orgId);

    return jsonOk({
      teams,
      activeTeamId: orgCtx.activeTeamId,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
