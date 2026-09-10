import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { env } from "@/lib/env";
import { createConnectedAccount, generateOnboardingLink, getOnboardingStatus } from "@/server/stripe/onboarding";
import { z } from "zod";

const onboardingSchema = z.object({
  entityType: z.enum(["individual", "company"]).optional(),
});

// POST /api/stripe/onboarding — create connected account + generate Account Link
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "business:update");

    const limited = rateLimitHeaders(`stripe-onboarding:${getClientIp(req)}`, { limit: 5, windowMs: 60_000 });
    if (limited) return limited;

    const body = await readJson(req).catch(() => ({}));
    const parsed = onboardingSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const user = session.user;
    const email = user.email;
    if (!email) {
      return jsonError("A user email is required for Stripe onboarding", 400);
    }

    // Create connected account (idempotent — returns existing if already created)
    const { accountId } = await createConnectedAccount(
      businessId,
      email,
      user.name || "Business",
      parsed.data.entityType ?? "individual",
    );

    // Generate hosted onboarding link
    const returnUrl = `${env.appUrl}/api/stripe/onboarding/return`;
    const refreshUrl = `${env.appUrl}/api/stripe/onboarding/refresh`;
    const result = await generateOnboardingLink(businessId, returnUrl, refreshUrl);

    await writeAudit({
      action: "stripe.onboarding.start",
      businessId,
      userId: session.user.id,
      ip: getClientIp(req),
      metadata: { accountId },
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

// GET /api/stripe/onboarding — return onboarding status
export async function GET() {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "business:read");

    const status = await getOnboardingStatus(businessId);
    return jsonOk(status);
  } catch (e) {
    return handleApiError(e);
  }
}
