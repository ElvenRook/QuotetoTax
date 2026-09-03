import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { sendQuoteFollowUp } from "@/server/email";
import { handleApiError, jsonOk, jsonError, getClientIp, readJson } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db";

// POST /api/quotations/[id]/follow-up — send a follow-up email for a SENT quotation.
// Rate limit: 1 follow-up per quote per day.
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    if (!rateLimit(`followup:${session.user.id}`, { limit: 10, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    // Rate limit: 1 follow-up per quote per day
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const existingFollowUp = await db.emailRecord.findFirst({
      where: {
        quotationId: id,
        createdAt: { gte: today },
        body: { contains: "following up" },
      },
    });
    if (existingFollowUp) {
      return jsonError("A follow-up has already been sent for this quotation today. Please try again tomorrow.", 429);
    }

    const body = (await readJson(req).catch(() => ({}))) as Record<string, unknown>;
    const message = typeof body?.message === "string" ? body.message : undefined;

    const result = await sendQuoteFollowUp(session.user.id, id, { message });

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
