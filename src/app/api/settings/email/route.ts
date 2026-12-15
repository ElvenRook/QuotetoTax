import { NextRequest } from "next/server";

import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { can } from "@/server/rbac";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { ApiError } from "@/server/errors";
import { isInstallerManaged } from "@/lib/env";
import { businessEmailConfigSchema } from "@/lib/email-config-schema";
import {
  assertSafeBusinessEmailConfig,
  deleteBusinessEmailConfig,
  getBusinessEmailConfigSafe,
  upsertBusinessEmailConfig,
  type BusinessEmailConfigInput,
} from "@/server/email-config";
import { emailStatusForBusiness } from "@/server/email-transport";

function toInput(payload: ReturnType<typeof businessEmailConfigSchema.parse>): BusinessEmailConfigInput {
  return {
    provider: payload.provider,
    enabled: payload.enabled ?? true,
    fromName: payload.fromName ?? null,
    fromEmail: payload.fromEmail,
    replyTo: payload.replyTo || null,
    smtpHost: payload.smtpHost,
    smtpPort: payload.smtpPort,
    smtpSecure: payload.smtpSecure ?? false,
    smtpUser: payload.smtpUser,
    smtpPass: payload.smtpPass?.trim() || null,
    imapEnabled: payload.imapEnabled ?? false,
    imapHost: payload.imapHost ?? null,
    imapPort: payload.imapPort ?? null,
    imapSecure: payload.imapSecure ?? true,
    imapUser: payload.imapUser ?? null,
    imapPass: payload.imapPass?.trim() || null,
    imapSaveSent: payload.imapSaveSent ?? false,
  };
}

async function validateHosts(input: BusinessEmailConfigInput): Promise<void> {
  try {
    await assertSafeBusinessEmailConfig(input);
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(e instanceof Error ? e.message : "Check the mail server settings.", 400);
  }
}

// GET /api/settings/email — the business's mail config (secrets masked).
export async function GET() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:read");

    const config = await getBusinessEmailConfigSafe(orgCtx.businessId);
    return jsonOk({
      config,
      status: await emailStatusForBusiness(orgCtx.businessId),
      canEdit: can(orgCtx.role, "email:configure", orgCtx.customPermissions),
      installerManaged: isInstallerManaged(),
    });
  } catch (e) {
    return handleApiError(e, { url: "/api/settings/email", method: "GET" });
  }
}

// PUT /api/settings/email — create or update the business's mail account.
export async function PUT(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "email:configure");
    const rl = rateLimitHeaders(`email-config:${session.user.id}`, { limit: 10, windowMs: 60_000 });
    if (rl) return rl;

    const parsed = businessEmailConfigSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return jsonError("Please check the email settings", 400, parsed.error.flatten().fieldErrors);
    }

    const input = toInput(parsed.data);
    await validateHosts(input);
    const config = await upsertBusinessEmailConfig(businessId, input);

    await writeAudit({
      action: "email.config.updated",
      userId: session.user.id,
      businessId,
      metadata: {
        provider: input.provider,
        smtpHost: input.smtpHost,
        imapEnabled: input.imapEnabled,
        saveSent: input.imapSaveSent ?? false,
      },
      ip: getClientIp(req),
    });

    return jsonOk({ config, status: await emailStatusForBusiness(businessId) });
  } catch (e) {
    return handleApiError(e, { url: "/api/settings/email", method: "PUT" });
  }
}

// DELETE /api/settings/email — stop using the stored account (falls back to
// the instance EMAIL_* config, if any).
export async function DELETE(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "email:configure");

    const deleted = await deleteBusinessEmailConfig(businessId);
    await writeAudit({
      action: "email.config.deleted",
      userId: session.user.id,
      businessId,
      metadata: { deleted },
      ip: getClientIp(req),
    });
    return jsonOk({ deleted, status: await emailStatusForBusiness(businessId) });
  } catch (e) {
    return handleApiError(e, { url: "/api/settings/email", method: "DELETE" });
  }
}
