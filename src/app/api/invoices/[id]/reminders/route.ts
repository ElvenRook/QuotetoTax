import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getReminderStatus, manuallyTriggerChaser } from "@/server/reminders";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { requireBusinessId } from "@/server/business-id";

// GET /api/invoices/[id]/reminders — list reminder history
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const businessId = await requireBusinessId(session.user.id);
    const reminders = await getReminderStatus(id, businessId);
    return jsonOk({ reminders });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/invoices/[id]/reminders — manually trigger a chaser
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `chaser:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 5, windowMs: 60_000 }); if (rl) return rl;

    const result = await manuallyTriggerChaser(session.user.id, id);
    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "reminder.manual_chaser",
      userId: session.user.id,
      businessId,
      invoiceId: id,
      metadata: { emailRecordId: result.record.id },
      ip: getClientIp(req),
    });

    return jsonOk({ emailRecord: result.record });
  } catch (e) {
    return handleApiError(e);
  }
}
