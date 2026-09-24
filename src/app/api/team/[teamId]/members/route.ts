import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getTeamMembers } from "@/server/teams";
import { db } from "@/server/db";
import { handleApiError, jsonError, jsonOk } from "@/server/api-utils";

// GET /api/team/[teamId]/members
export async function GET(_req: NextRequest, { params }: { params: Promise<{ teamId: string }> }) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "team:read");
    const { teamId } = await params;
    const team = await db.team.findFirst({
      where: { id: teamId, organizationId: orgCtx.orgId },
      select: { id: true },
    });
    if (!team) return jsonError("Team not found", 404);
    const members = await getTeamMembers(teamId, orgCtx.orgId);
    return jsonOk({ members });
  } catch (e) {
    return handleApiError(e);
  }
}
