import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, readJson } from "@/server/api-utils";
import { sendTestSms } from "@/server/sms-senders";
import { testSmsSchema } from "@/lib/validators";
import { rateLimitHeaders } from "@/server/rate-limit";

// POST /api/settings/test-sms
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:read");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const body = await readJson(req);
    const parsed = testSmsSchema.safeParse(body);
    if (!parsed.success) {
      return handleApiError(parsed.error);
    }

    await sendTestSms(parsed.data.to);
    return jsonOk({ sent: true });
  } catch (e) {
    return handleApiError(e);
  }
}
