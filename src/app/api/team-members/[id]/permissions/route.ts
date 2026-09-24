import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { db } from "@/server/db";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { GRANTABLE_PERMISSIONS } from "@/lib/rbac-grantable";
import { rateLimitHeaders } from "@/server/rate-limit";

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
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const { orgId } = orgCtx;
    // Grants are an owner power — `team:update` (held by admin) was the
    // escalation vector in audit finding R-01. Owner short-circuit in can().
    if (orgCtx.role !== "owner") {
      return jsonError("Forbidden", 403);
    }

    const body = await readJson(req);
    const parsed = permissionsSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }
    const { userId, permissions } = parsed.data;

    // No self-grants (R-01): a compromised admin must not be able to grow
    // its own privileges.
    if (userId === orgCtx.session.user.id) {
      return jsonError("Cannot change your own permissions", 403);
    }

    // Allowlist only (R-01): arbitrary strings (settings:update, business:*)
    // previously reached owner-equivalent checks through can()'s custom branch.
    const invalid = permissions.filter((p) => !GRANTABLE_PERMISSIONS.has(p));
    if (invalid.length > 0) {
      return jsonError("Unknown permissions", 422, { permissions: invalid });
    }

    const teamMemberId = await resolveTeamMemberId(userId, orgId);
    if (!teamMemberId) {
      return jsonError("Team member not found", 404);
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
