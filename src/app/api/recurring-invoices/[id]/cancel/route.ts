import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { cancelRecurringInvoice } from "@/server/recurring-invoices";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

const cancelSchema = z.object({
  reason: z.string().max(500).optional(),
});

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`recurring-state:${session.user.id}`, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = cancelSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const recurring = await cancelRecurringInvoice(businessId, id, parsed.data.reason);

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
