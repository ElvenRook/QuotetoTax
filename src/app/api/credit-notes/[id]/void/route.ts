import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { voidCreditNote } from "@/server/invoices";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

const voidSchema = z.object({
  reason: z.string().max(500).optional(),
});

// POST /api/credit-notes/[id]/void — void an issued credit note
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`credit-note:${session.user.id}`, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = voidSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const creditNote = await voidCreditNote(businessId, id, session.user.id, parsed.data.reason);

    await writeAudit({
      action: "credit-note.void",
      userId: session.user.id,
      businessId,
      invoiceId: id,
      metadata: {
        creditNoteNumber: creditNote.invoiceNumber,
        voidReason: parsed.data.reason ?? null,
      },
      ip: getClientIp(req),
    });

    return jsonOk({ creditNote });
  } catch (e) {
    return handleApiError(e);
  }
}
