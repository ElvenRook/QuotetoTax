import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getTeamMembers } from "@/server/teams";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/team/[teamId]/members
export async function GET(_req: NextRequest, { params }: { params: Promise<{ teamId: string }> }) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "team:read");
    const { teamId } = await params;
    const members = await getTeamMembers(teamId);
    return jsonOk({ members });
  } catch (e) {
    return handleApiError(e);
  }
}
