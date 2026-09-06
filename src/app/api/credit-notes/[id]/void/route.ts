import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/server/session";
import { voidCreditNote } from "@/server/invoices";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { requireBusinessId } from "@/server/business-id";

const voidSchema = z.object({
  reason: z.string().max(500).optional(),
});

// POST /api/credit-notes/[id]/void — void an issued credit note
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const rl = rateLimitHeaders(`credit-note:${session.user.id}`, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = voidSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const creditNote = await voidCreditNote(session.user.id, id, parsed.data.reason);

    const businessId = await requireBusinessId(session.user.id);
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
