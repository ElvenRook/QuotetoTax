import "server-only";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth, type Session } from "@/server/auth";
import { db } from "@/server/db";
import { env } from "@/lib/env";
import { ApiError } from "@/server/errors";
import { assertEmailVerifiedApi, EMAIL_NOT_VERIFIED_MSG } from "@/server/session";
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
  /** True when the current request's User-Agent differs from the session's original UA. */
  uaChanged: boolean;
}

// ---------------------------------------------------------------------------
// 2FA enforcement (shared with session.ts)
// ---------------------------------------------------------------------------

const GRACE_PERIOD_DAYS = 7;
const GRACE_PERIOD_MS = GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000;

/**
 * Auto-resolve persistence guard.
 *
 * Better Auth's cookie cache (60s) can keep serving a session whose
 * activeOrganizationId was set after the cache was minted, so every request
 * in that window sees a null orgId and used to re-UPDATE the same session
 * row — pg_stat_statements showed 131k such writes in 3 days. Deduplicate:
 * at most one lookup+write per session per 120s, and the write only touches
 * rows that are actually null (updateMany + IS NULL filter → no-op otherwise).
 */
const ORG_RESOLVE_TTL_MS = 120_000;
const ORG_RESOLVE_MAX_ENTRIES = 1000;
const orgResolveCache = new Map<string, { orgId: string; ts: number }>();

async function check2fa(user: {
  id: string;
  twoFactorEnabled?: boolean | null;
}): Promise<{ ok: true } | { ok: false; reason: string }> {
  if (!env.require2fa) return { ok: true };

  // Fast path: session user already carries this from the twoFactor plugin.
  if (user.twoFactorEnabled) return { ok: true };

  const row = await db.user.findUnique({
    where: { id: user.id },
    select: { twoFactorEnabled: true, twoFactorGracePeriodEndsAt: true },
  });
  if (!row) return { ok: true };

  if (row.twoFactorEnabled) return { ok: true };

  if (!row.twoFactorGracePeriodEndsAt) {
    const endsAt = new Date(Date.now() + GRACE_PERIOD_MS);
    await db.user.update({ where: { id: user.id }, data: { twoFactorGracePeriodEndsAt: endsAt } }).catch(() => {});
    return { ok: true };
  }

  if (new Date() < row.twoFactorGracePeriodEndsAt) return { ok: true };

  return {
    ok: false,
    reason: "Two-factor authentication is required. Please set up 2FA to continue.",
  };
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

  // Email verification enforcement — this guard does its own getSession, so
  // it must check independently of session.ts's requireUser/requireApiUser.
  assertEmailVerifiedApi(session.user);

  // 2FA enforcement — block access if 2FA is required but not enabled
  const twoFA = await check2fa(session.user);
  if (!twoFA.ok) throw new ApiError(twoFA.reason, 403);

  let orgId = session.session.activeOrganizationId;

  // Auto-resolve from user's business when active org is missing (e.g. seeded DB)
  if (!orgId) {
    const sessionId = session.session.id;
    // No session id → no persistence (Prisma would drop an undefined `id`
    // filter) and no caching — fall through to a plain lookup every time.
    const cacheKey = sessionId ? `${sessionId}:${session.user.id}` : null;
    const now = Date.now();
    const cached = cacheKey ? orgResolveCache.get(cacheKey) : undefined;
    if (cached && now - cached.ts < ORG_RESOLVE_TTL_MS) {
      orgId = cached.orgId;
    } else {
      const business = await db.business.findFirst({
        where: { ownerId: session.user.id, deletedAt: null },
        select: { organizationId: true },
      });
      if (business?.organizationId) {
        orgId = business.organizationId;
        if (sessionId) {
          // Persist so subsequent requests don't hit this path. updateMany with
          // an IS NULL filter makes the write a no-op when the row already has
          // an org (stale cookie-cache reads), instead of rewriting it each time.
          try {
            await db.session.updateMany({
              where: { id: sessionId, activeOrganizationId: null },
              data: { activeOrganizationId: orgId },
            });
          } catch {
            // Best-effort — not fatal if update fails
          }
          if (orgResolveCache.size >= ORG_RESOLVE_MAX_ENTRIES) orgResolveCache.clear();
          orgResolveCache.set(cacheKey as string, { orgId, ts: now });
        }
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

  // UA consistency check
  const currentUA = h.get("user-agent") ?? "";
  const storedUA = session.session.userAgent ?? "";
  const uaChanged = Boolean(storedUA) && Boolean(currentUA) && normalizeUA(storedUA) !== normalizeUA(currentUA);

  return {
    session,
    orgId,
    role: toAppRole(member.role),
    memberId: member.id,
    businessId: business.id,
    business,
    customPermissions,
    activeTeamId,
    uaChanged,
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
    if (e instanceof ApiError && e.status === 403 && e.message === EMAIL_NOT_VERIFIED_MSG) {
      redirect("/auth/verify-email");
    }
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

/**
 * Normalize a User-Agent string to a device family fingerprint.
 * Compares browser family + OS family (ignores version numbers).
 */
function normalizeUA(ua: string): string {
  let browser = "other";
  if (/chrome/i.test(ua) && !/edg/i.test(ua)) browser = "chrome";
  else if (/firefox/i.test(ua)) browser = "firefox";
  else if (/safari/i.test(ua) && !/chrome/i.test(ua)) browser = "safari";
  else if (/edg/i.test(ua)) browser = "edge";

  let os = "other";
  if (/windows/i.test(ua)) os = "windows";
  else if (/mac os/i.test(ua)) os = "mac";
  else if (/linux/i.test(ua)) os = "linux";
  else if (/android/i.test(ua)) os = "android";
  else if (/iphone|ipad/i.test(ua)) os = "ios";

  return `${browser}|${os}`;
}
