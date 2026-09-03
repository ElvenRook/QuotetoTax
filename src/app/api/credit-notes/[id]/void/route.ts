import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/server/session";
import { voidCreditNote, tenantId } from "@/server/invoices";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

const voidSchema = z.object({
  reason: z.string().max(500).optional(),
});

// POST /api/credit-notes/[id]/void — void an issued credit note
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const body = await readJson(req);
    const parsed = voidSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const creditNote = await voidCreditNote(session.user.id, id, parsed.data.reason);

    const businessId = await tenantId(session.user.id);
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
