import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type Session } from "@/server/auth";
import { db } from "@/server/db";
import { ApiError } from "@/server/errors";
import { toAppRole, type AppRole } from "@/server/rbac";
import type { Business } from "@prisma/client";

export interface OrgContext {
  session: Session;
  orgId: string;
  role: AppRole;
  memberId: string;
  businessId: string;
  business: Business;
  customPermissions: string[];
  /** Active team within the org, or null when viewing "All Teams". */
  activeTeamId: string | null;
}

/**
 * Resolve the active organization from the session.
 * Throws 401 if not signed in, 400 if no active org, 403 if not a member.
 * Also resolves the businessId from the organization.
 */
export async function requireOrg(): Promise<OrgContext> {
  const h = await headers();
  const session = await auth.api.getSession({ headers: h });
  if (!session?.user) throw new ApiError("Not signed in", 401);

  let orgId = session.session.activeOrganizationId;

  // Auto-resolve from user's business when active org is missing (e.g. seeded DB)
  if (!orgId) {
    const business = await db.business.findFirst({
      where: { ownerId: session.user.id, deletedAt: null },
      select: { organizationId: true },
    });
    if (business?.organizationId) {
      orgId = business.organizationId;
      // Persist so subsequent requests don't hit this path
      try {
        await db.session.update({
          where: { id: session.session.id },
          data: { activeOrganizationId: orgId },
        });
      } catch {
        // Best-effort — not fatal if update fails
      }
    }
  }

  if (!orgId) throw new ApiError("No active organization", 400);

  // Verify membership
  const member = await db.member.findFirst({
    where: { organizationId: orgId, userId: session.user.id },
  });
  if (!member) throw new ApiError("Not a member of this organization", 403);

  // Resolve business from organization
  const business = await db.business.findFirst({
    where: { organizationId: orgId, deletedAt: null },
  });
  if (!business) throw new ApiError("No business profile found for this organization", 404);

  // Read activeTeamId from session — validate it belongs to this org
  let activeTeamId: string | null = session.session.activeTeamId ?? null;
  if (activeTeamId) {
    const team = await db.team.findFirst({
      where: { id: activeTeamId, organizationId: orgId },
      select: { id: true },
    });
    if (!team) activeTeamId = null; // stale team reference — treat as "All Teams"
  }

  // Fetch custom permissions via TeamMember → Team → Organization
  let customPermissions: string[] = [];
  try {
    const teamMembers = await db.teamMember.findMany({
      where: { userId: session.user.id },
      include: { team: { select: { organizationId: true } } },
    });
    const orgTeamMemberIds = teamMembers
      .filter((tm) => tm.team.organizationId === orgId)
      .map((tm) => tm.id);

    if (orgTeamMemberIds.length > 0) {
      const perms = await db.teamMemberPermission.findMany({
        where: { teamMemberId: { in: orgTeamMemberIds } },
        select: { permission: true },
      });
      customPermissions = [...new Set(perms.map((p) => p.permission))];
    }
  } catch {
    // Team permissions are optional — degrade gracefully
  }

  return {
    session,
    orgId,
    role: toAppRole(member.role),
    memberId: member.id,
    businessId: business.id,
    business,
    customPermissions,
    activeTeamId,
  };
}

/**
 * Server component guard — redirects instead of throwing.
 */
export async function requireOrgPage(): Promise<OrgContext> {
  try {
    return await requireOrg();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) redirect("/auth/signin");
    if (e instanceof ApiError && e.status === 400) redirect("/onboarding");
    throw e;
  }
}

/**
 * Check if the current user is a member of a specific org.
 */
export async function isMemberOf(orgId: string): Promise<boolean> {
  try {
    const h = await headers();
    const session = await auth.api.getSession({ headers: h });
    if (!session?.user) return false;

    const member = await db.member.findFirst({
      where: { organizationId: orgId, userId: session.user.id },
    });
    return !!member;
  } catch {
    return false;
  }
}

/**
 * Get all organizations the current user belongs to.
 */
export async function listMyOrganizations() {
  const h = await headers();
  const session = await auth.api.getSession({ headers: h });
  if (!session?.user) return [];

  const memberships = await db.member.findMany({
    where: { userId: session.user.id },
    include: { organization: true },
  });

  return memberships.map((m) => ({
    id: m.organization.id,
    name: m.organization.name,
    slug: m.organization.slug,
    role: toAppRole(m.role),
    logo: m.organization.logo,
  }));
}

/**
 * Resolve a business by organization ID with settings.
 * Throws 404 if not found.
 */
export async function requireBusinessByOrg(orgId: string) {
  const business = await db.business.findFirst({
    where: { organizationId: orgId, deletedAt: null },
    include: { settings: true },
  });
  if (!business) throw new ApiError("No business profile found for this organization", 404);
  const settings = business.settings ?? (await db.businessSettings.create({ data: { businessId: business.id } }));
  return { businessId: business.id, vatNumber: business.vatNumber ?? null, settings };
}
