import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getReminderStatus, manuallyTriggerChaser } from "@/server/reminders";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// GET /api/invoices/[id]/reminders — list reminder history
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:read");
    const { id } = await params;
    const reminders = await getReminderStatus(id, businessId);
    return jsonOk({ reminders });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/invoices/[id]/reminders — manually trigger a chaser
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:create");
    const { id } = await params;

    const bucketKey = `chaser:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 5, windowMs: 60_000 }); if (rl) return rl;

    const result = await manuallyTriggerChaser(session.user.id, businessId, id);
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
