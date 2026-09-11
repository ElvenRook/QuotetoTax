import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { db } from "@/server/db";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";

const permissionsSchema = z.object({
  userId: z.string().min(1),
  permissions: z.array(z.string().trim().min(1).max(120)).max(100),
});

async function resolveTeamMemberId(userId: string, orgId: string): Promise<string | null> {
  const teamMembers = await db.teamMember.findMany({
    where: { userId },
    include: { team: { select: { organizationId: true } } },
  });
  const match = teamMembers.find((tm) => tm.team.organizationId === orgId);
  return match?.id ?? null;
}

export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { orgId } = orgCtx;
    authorizeOrg(orgCtx, "team:read");

    const userId = req.nextUrl.searchParams.get("userId");
    if (!userId) {
      return jsonOk({ permissions: [] });
    }

    const teamMemberId = await resolveTeamMemberId(userId, orgId);
    if (!teamMemberId) {
      return jsonOk({ permissions: [] });
    }

    const permissions = await db.teamMemberPermission.findMany({
      where: { teamMemberId },
      select: { permission: true, grantedAt: true },
    });
    return jsonOk({ permissions: permissions.map((p) => p.permission) });
  } catch (e) {
    return handleApiError(e);
  }
}

export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { orgId } = orgCtx;
    authorizeOrg(orgCtx, "team:update");

    const body = await readJson(req);
    const parsed = permissionsSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }
    const { userId, permissions } = parsed.data;

    const teamMemberId = await resolveTeamMemberId(userId, orgId);
    if (!teamMemberId) {
      return jsonOk({ error: "Team member not found" });
    }

    await db.teamMemberPermission.deleteMany({ where: { teamMemberId } });

    if (permissions.length > 0) {
      await db.teamMemberPermission.createMany({
        data: permissions.map((permission: string) => ({
          teamMemberId,
          permission,
        })),
      });
    }

    return jsonOk({ success: true });
  } catch (e) {
    return handleApiError(e);
  }
}
