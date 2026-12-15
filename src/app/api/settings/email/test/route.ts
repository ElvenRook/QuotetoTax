import { NextRequest } from "next/server";

import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { ApiError } from "@/server/errors";
import { businessEmailConfigSchema } from "@/lib/email-config-schema";
import {
  assertSafeBusinessEmailConfig,
  getBusinessEmailConfig,
  type BusinessEmailConfigInput,
} from "@/server/email-config";
import {
  smtpFailureMessage,
  verifySmtpConnection,
} from "@/server/email-transport";
import { imapFailureMessage, verifyImapConnection } from "@/server/email-imap";

// POST /api/settings/email/test — verify the credentials in the form without
// saving. A blank password reuses the stored one, so users can re-test an
// existing account without re-typing the secret.
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "email:configure");
    const rl = rateLimitHeaders(`email-test:${session.user.id}`, { limit: 6, windowMs: 60_000 });
    if (rl) return rl;

    const parsed = businessEmailConfigSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return jsonError("Please check the email settings", 400, parsed.error.flatten().fieldErrors);
    }

    const existing = await getBusinessEmailConfig(businessId);
    const payload = parsed.data;
    const imapEnabled = Boolean(payload.imapEnabled);
    const smtpPass = payload.smtpPass?.trim() || existing?.smtpPass || "";
    // Blank IMAP password = same as SMTP (documented in the form).
    const imapPass = payload.imapPass?.trim() || existing?.imapPass || smtpPass;

    if (!smtpPass) {
      return jsonError("Enter the password for your email account.", 400, {
        smtpPass: ["Enter the password for your email account."],
      });
    }
    if (imapEnabled && !imapPass) {
      return jsonError("Enter the IMAP password, or use the same password as SMTP.", 400, {
        imapPass: ["Enter the IMAP password."],
      });
    }

    const input: BusinessEmailConfigInput = {
      provider: payload.provider,
      enabled: payload.enabled ?? true,
      fromName: payload.fromName ?? null,
      fromEmail: payload.fromEmail,
      replyTo: payload.replyTo || null,
      smtpHost: payload.smtpHost,
      smtpPort: payload.smtpPort,
      smtpSecure: payload.smtpSecure ?? false,
      smtpUser: payload.smtpUser,
      smtpPass,
      imapEnabled,
      imapHost: payload.imapHost ?? null,
      imapPort: payload.imapPort ?? null,
      imapSecure: payload.imapSecure ?? true,
      imapUser: payload.imapUser ?? null,
      imapPass,
      imapSaveSent: payload.imapSaveSent ?? false,
    };

    try {
      await assertSafeBusinessEmailConfig(input);
    } catch (e) {
      if (e instanceof ApiError) throw e;
      throw new ApiError(e instanceof Error ? e.message : "Check the mail server settings.", 400);
    }

    try {
      await verifySmtpConnection({
        host: input.smtpHost,
        port: input.smtpPort,
        secure: input.smtpSecure,
        user: input.smtpUser,
        pass: smtpPass,
      });
    } catch (e) {
      await writeAudit({
        action: "email.test_failed",
        userId: session.user.id,
        businessId,
        metadata: { stage: "smtp", provider: input.provider, host: input.smtpHost },
        ip: getClientIp(req),
      });
      return jsonError(smtpFailureMessage(e), 400);
    }

    let sentMailbox: string | null = null;
    if (imapEnabled && input.imapHost && input.imapPort) {
      try {
        const result = await verifyImapConnection({
          host: input.imapHost,
          port: input.imapPort,
          secure: input.imapSecure ?? true,
          user: input.imapUser || input.smtpUser,
          pass: imapPass,
        });
        sentMailbox = result.sentMailbox;
      } catch (e) {
        await writeAudit({
          action: "email.test_failed",
          userId: session.user.id,
          businessId,
          metadata: { stage: "imap", provider: input.provider, host: input.imapHost },
          ip: getClientIp(req),
        });
        return jsonError(imapFailureMessage(e), 400);
      }
    }

    await writeAudit({
      action: "email.test_passed",
      userId: session.user.id,
      businessId,
      metadata: { provider: input.provider, host: input.smtpHost, imapEnabled },
      ip: getClientIp(req),
    });

    return jsonOk({ smtp: true, imap: imapEnabled, sentMailbox });
  } catch (e) {
    return handleApiError(e, { url: "/api/settings/email/test", method: "POST" });
  }
}
