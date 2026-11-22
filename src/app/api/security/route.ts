import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { db } from "@/server/db";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { guardStats } from "@/server/security-guard";
import { rateLimitStats } from "@/server/rate-limit";
import { intParam } from "@/lib/query";

/**
 * Aggregate-only security stats for the admin dashboard (GET /api/security).
 *
 * Security events are recorded with tenant-agnostic identities (client IPs for
 * auth/guard/rate-limit events), so this endpoint deliberately returns
 * AGGREGATES ONLY — counts per action over a trailing window — and never raw
 * event details. That keeps it cross-tenant safe by construction (no identifiers
 * of other tenants' traffic are exposed) while still answering "are we under
 * attack / degraded?" without opening a new read surface.
 *
 * Authorisation: org member with the existing `audit:read` permission (same
 * gate as GET /api/audit — no new RBAC surface introduced).
 */

const SECURITY_ACTIONS = [
  "security.rate_limited",
  "auth.signin_failed",
  "auth.signin_blocked",
  "auth.reset_blocked",
  "auth.challenge_failed",
  "auth.complexity_blocked",
  "auth.guard_blocked",
  "ai.guard_blocked",
] as const;

export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "audit:read");

    const url = new URL(req.url);
    const days = intParam(url.searchParams.get("days"), 7, { min: 1, max: 30 });
    const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);

    const byAction = {} as Record<string, number>;
    let total = 0;
    for (const action of SECURITY_ACTIONS) {
      const count = await db.auditEvent.count({ where: { action, createdAt: { gte: since } } });
      byAction[action] = count;
      total += count;
    }

    const events = {
      periodDays: days,
      total,
      byAction,
    };

    const guard = guardStats();
    const limiter = rateLimitStats();

    return jsonOk({
      generatedAt: new Date().toISOString(),
      events,
      guard: { entries: guard.entries, bans: guard.bans },
      limiter,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
