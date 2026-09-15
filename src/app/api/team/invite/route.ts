import { NextRequest } from "next/server";
import { headers } from "next/headers";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { auth } from "@/server/auth";
import { env } from "@/lib/env";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { createNotification, NOTIFICATION_TYPES } from "@/server/notifications";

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

    const body = await readJson(req);
    const email = typeof body?.email === "string" ? body.email.trim() : "";
    const inviteRole = (typeof body?.role === "string" ? body.role : "member") as "owner" | "admin" | "member";

    if (!email) return jsonError("Email is required", 400);
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return jsonError("Invalid email address", 400);
    }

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
