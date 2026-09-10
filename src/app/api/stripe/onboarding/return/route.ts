import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { handleApiError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { syncAccountStatus } from "@/server/stripe/account-status";

export const runtime = "nodejs";

// GET /api/stripe/onboarding/return — handle return from Stripe hosted onboarding
// Redirects to the settings page. Stripe fires account.updated webhooks to update status.
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;

    // Sync account status now (webhook may be delayed)
    await syncAccountStatus(businessId);

    await writeAudit({
      action: "stripe.onboarding.return",
      businessId,
      userId: session.user.id,
    });

    // Redirect to settings payments section
    const url = new URL(req.url);
    const baseUrl = `${url.protocol}//${url.host}`;
    return Response.redirect(`${baseUrl}/settings`);
  } catch (e) {
    return handleApiError(e);
  }
}
