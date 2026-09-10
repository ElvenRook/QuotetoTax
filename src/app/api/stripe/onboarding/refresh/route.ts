import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { env } from "@/lib/env";
import { generateOnboardingLink } from "@/server/stripe/onboarding";

// GET /api/stripe/onboarding/refresh — regenerate an expired Account Link
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "business:update");

    const limited = rateLimitHeaders(`stripe-onboarding-refresh:${getClientIp(req)}`, { limit: 10, windowMs: 60_000 });
    if (limited) return limited;

    const returnUrl = `${env.appUrl}/api/stripe/onboarding/return`;
    const refreshUrl = `${env.appUrl}/api/stripe/onboarding/refresh`;
    const result = await generateOnboardingLink(businessId, returnUrl, refreshUrl);

    await writeAudit({
      action: "stripe.onboarding.refresh",
      businessId,
      userId: session.user.id,
      ip: getClientIp(req),
      metadata: { accountId: result.accountId },
    });

    return jsonOk({
      url: result.url,
      expiresAt: result.expiresAt.toISOString(),
      accountId: result.accountId,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
