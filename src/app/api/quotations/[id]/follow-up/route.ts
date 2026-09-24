import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { sendQuoteFollowUp } from "@/server/email";
import { handleApiError, jsonOk, jsonError, getClientIp, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db";

const followUpSchema = z.object({
  message: z.string().optional(),
});

// POST /api/quotations/[id]/follow-up — send a follow-up email for a SENT quotation.
// Rate limit: 1 follow-up per quote per day.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "quotation:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`followup:${session.user.id}`, { limit: 10, windowMs: 60_000 }); if (rl) return rl;

    // Rate limit: 1 follow-up per quote per day
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const existingFollowUp = await db.emailRecord.findFirst({
      where: {
        quotationId: id,
        businessId,
        createdAt: { gte: today },
        body: { contains: "following up" },
      },
    });
    if (existingFollowUp) {
      return jsonError("A follow-up has already been sent for this quotation today. Please try again tomorrow.", 429);
    }

    const body = (await readJson(req).catch(() => ({}))) as Record<string, unknown>;
    const parsed = followUpSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }
    const message = parsed.data.message;

    const result = await sendQuoteFollowUp(session.user.id, businessId, id, { message });

    await writeAudit({
      action: "quotation.follow_up.sent",
      userId: session.user.id,
      businessId: result.record.businessId,
      metadata: { quotationId: id, emailRecordId: result.record.id },
      ip: getClientIp(req),
    });

    return jsonOk({ sent: true });
  } catch (e) {
    return handleApiError(e);
  }
}
