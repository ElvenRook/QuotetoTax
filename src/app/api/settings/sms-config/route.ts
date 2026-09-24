import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import {
  upsertSmsConfig,
  getSmsConfigSafe,
  deleteSmsConfig,
} from "@/server/sms-config";

// ---------------------------------------------------------------------------
// Request body schema
// ---------------------------------------------------------------------------

const saveConfigSchema = z.object({
  provider: z.string().min(1, "Provider is required"),
  accountSid: z.string().min(1, "Account SID / URL is required"),
  authToken: z.string().min(1, "Auth Token is required"),
  fromNumber: z.string().default(""),
});

// ---------------------------------------------------------------------------
// GET /api/settings/sms-config — get current SMS config (safe output)
// ---------------------------------------------------------------------------

export async function GET() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:read");

    const config = await getSmsConfigSafe(orgCtx.businessId);
    return jsonOk({ config });
  } catch (e) {
    return handleApiError(e);
  }
}

// ---------------------------------------------------------------------------
// POST /api/settings/sms-config — save SMS credentials
// ---------------------------------------------------------------------------

export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:manage");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const body = await readJson(req);
    const parsed = saveConfigSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request body", 400, parsed.error.flatten().fieldErrors);
    }

    const { provider, accountSid, authToken, fromNumber } = parsed.data;

    if (provider !== "twilio" && provider !== "http") {
      return jsonError("Provider must be 'twilio' or 'http'.", 400);
    }

    await upsertSmsConfig(orgCtx.businessId, {
      provider,
      accountSid,
      authToken,
      fromNumber,
    });

    const safe = await getSmsConfigSafe(orgCtx.businessId);
    return jsonOk({ saved: true, config: safe });
  } catch (e) {
    return handleApiError(e);
  }
}

// ---------------------------------------------------------------------------
// DELETE /api/settings/sms-config — remove SMS credentials
// ---------------------------------------------------------------------------

export async function DELETE() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:manage");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    await deleteSmsConfig(orgCtx.businessId);
    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
