import "server-only";

import { db } from "@/server/db";

/**
 * Recount `Team.memberCount` for a single team by counting its `TeamMember` rows.
 * Called by Better Auth hooks after add/remove and by the backfill script.
 */
export async function recountTeamMembers(teamId: string): Promise<number> {
  const count = await db.teamMember.count({ where: { teamId } });
  await db.team.update({
    where: { id: teamId },
    data: { memberCount: count },
  });
  return count;
}

/**
 * Recount `Team.memberCount` for every team in the given organization.
 * Useful for backfill / consistency checks.
 */
export async function recountAllTeamMembers(organizationId: string): Promise<void> {
  const teams = await db.team.findMany({
    where: { organizationId },
    select: { id: true },
  });

  for (const team of teams) {
    await recountTeamMembers(team.id);
  }
}

/**
 * Recount `Team.memberCount` for ALL teams across all organizations.
 * Used by the backfill script.
 */
export async function recountAllTeams(): Promise<{ teamId: string; count: number }[]> {
  const teams = await db.team.findMany({ select: { id: true } });
  const results: { teamId: string; count: number }[] = [];

  for (const team of teams) {
    const count = await recountTeamMembers(team.id);
    results.push({ teamId: team.id, count });
  }

  return results;
}

// ---------------------------------------------------------------------------
// Active team helpers
// ---------------------------------------------------------------------------

/**
 * Set the active team for a session. Pass `null` to clear (switch to "All Teams").
 * Validates that the team belongs to the given organization.
 * Returns the validated teamId or null.
 */
export async function setActiveTeam(
  sessionId: string,
  teamId: string | null,
  organizationId: string,
): Promise<string | null> {
  if (!teamId) {
    await db.session.update({
      where: { id: sessionId },
      data: { activeTeamId: null },
    });
    return null;
  }

  // Validate team belongs to org
  const team = await db.team.findFirst({
    where: { id: teamId, organizationId },
    select: { id: true },
  });
  if (!team) return null;

  await db.session.update({
    where: { id: sessionId },
    data: { activeTeamId: team.id },
  });
  return team.id;
}

/**
 * List teams the user belongs to within an organization.
 * Returns teams with memberCount for display in the team switcher.
 */
export async function getUserOrgTeams(userId: string, organizationId: string) {
  const teamMembers = await db.teamMember.findMany({
    where: {
      userId,
      team: { organizationId },
    },
    include: {
      team: {
        select: {
          id: true,
          name: true,
          memberCount: true,
          createdAt: true,
        },
      },
    },
    orderBy: { team: { name: "asc" } },
  });

  return teamMembers.map((tm) => tm.team);
}

/**
 * Check if a user is a member of a specific team.
 */
export async function isTeamMember(userId: string, teamId: string): Promise<boolean> {
  const count = await db.teamMember.count({
    where: { userId, teamId },
  });
  return count > 0;
}

/**
 * Require a user to be a member of a specific team within an org.
 * Throws if not a member.
 */
export async function requireTeamMembership(
  userId: string,
  teamId: string,
  organizationId: string,
): Promise<void> {
  const team = await db.team.findFirst({
    where: { id: teamId, organizationId },
    select: { id: true },
  });
  if (!team) throw new Error("Team not found in this organization");

  const isMember = await isTeamMember(userId, teamId);
  if (!isMember) throw new Error("Not a member of this team");
}

/** Get all members of a team (users who belong to it), org-scoped (R-05). */
export async function getTeamMembers(teamId: string, organizationId: string) {
  const members = await db.teamMember.findMany({
    where: {
      teamId,
      team: { organizationId },
    },
    include: {
      user: { select: { id: true, name: true, email: true, image: true } },
    },
    orderBy: { user: { name: "asc" } },
  });
  return members.map((tm) => tm.user);
}
