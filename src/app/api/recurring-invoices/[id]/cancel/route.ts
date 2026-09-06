import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/server/session";
import { cancelRecurringInvoice } from "@/server/recurring-invoices";
import { requireBusinessId } from "@/server/business-id";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

const cancelSchema = z.object({
  reason: z.string().max(500).optional(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const rl = rateLimitHeaders(`recurring-state:${session.user.id}`, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = cancelSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const recurring = await cancelRecurringInvoice(session.user.id, id, parsed.data.reason);

    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "recurring-invoice.cancel",
      userId: session.user.id,
      businessId,
      metadata: { recurringInvoiceId: id, title: recurring.title, reason: parsed.data.reason ?? null },
      ip: getClientIp(req),
    });
    return jsonOk({ recurring });
  } catch (e) {
    return handleApiError(e);
  }
}
