import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { auth } from "@/server/auth";
import { env } from "@/lib/env";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { createNotification, NOTIFICATION_TYPES } from "@/server/notifications";
import { rateLimitHeaders } from "@/server/rate-limit";

const inviteSchema = z.object({
  email: z
    .string()
    .trim()
    .min(3)
    .max(320)
    .regex(/^[^\s@]+@[^\s@]+\.[^\s@]+$/, "Invalid email address"),
  role: z.enum(["owner", "admin", "member"]).default("member"),
});

/**
 * POST /api/team/invite — invite a team member to the organization.
 *
 * Calls requireOrg() first to ensure activeOrganizationId is set on the
 * session (auto-resolves from the user's business when missing), then
 * delegates to Better Auth's createInvitation endpoint.
 *
 * Returns the invitation ID and the accept URL so the caller can show
 * a copyable link when email delivery is unavailable.
 */
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { orgId } = orgCtx;
    authorizeOrg(orgCtx, "team:create");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const body = await readJson(req);
    const parsed = inviteSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }
    const email = parsed.data.email;
    const inviteRole = parsed.data.role;

    // Call Better Auth's createInvitation endpoint server-side.
    // The session already has activeOrganizationId set by requireOrg().
    const h = await headers();
    const result = await auth.api.createInvitation({
      body: {
        email,
        role: inviteRole,
        organizationId: orgId,
      },
      headers: h,
    });

    const invitationId = (result as Record<string, unknown>)?.id
      ?? (result as { invitation?: { id?: string } })?.invitation?.id
      ?? "";

    const acceptUrl = invitationId
      ? `${env.appUrl}/auth/accept-invitation?id=${invitationId}`
      : "";

    // Fire-and-forget: notify the inviter that an invitation was sent
    const sessionUser = orgCtx.session?.user;
    if (sessionUser) {
      createNotification({
        userId: sessionUser.id,
        organizationId: orgId,
        actorId: sessionUser.id,
        type: NOTIFICATION_TYPES.TEAM_INVITE,
        title: `Invitation sent to ${email}`,
        body: `You invited ${email} to join as ${inviteRole}.`,
      });
    }

    return jsonOk({
      email,
      role: inviteRole,
      invitationId,
      acceptUrl,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
