import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { sendTestEmail } from "@/server/email";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

const testEmailSchema = z.object({
  to: z.string().email("Enter a valid email address"),
});

// POST /api/settings/test-email — send a test email through the configured provider
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const rl = rateLimitHeaders(`test-email:${session.user.id}`, { limit: 5, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = testEmailSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the recipient address", 400, parsed.error.flatten().fieldErrors);
    }

    await sendTestEmail(parsed.data.to);

    await writeAudit({
      action: "settings.test_email.sent",
      userId: session.user.id,
      businessId,
      metadata: { to: parsed.data.to },
      ip: getClientIp(req),
    });

    return jsonOk({ sent: true });
  } catch (e) {
    return handleApiError(e);
  }
}