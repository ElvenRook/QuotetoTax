import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getInvoiceForOwner, allocateCreditNote } from "@/server/invoices";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { requireBusinessId } from "@/server/business-id";

// POST /api/credit-notes/[id]/allocate — allocate a credit note against an invoice
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const body = await readJson(req);

    const rl = rateLimitHeaders(`credit-note:${session.user.id}`, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const creditNote = await getInvoiceForOwner(session.user.id, id);
    if (creditNote.type !== "CREDIT_NOTE") {
      return jsonError("Not a credit note", 404);
    }

    const targetInvoiceId = typeof body.invoiceId === "string" ? body.invoiceId : null;
    if (!targetInvoiceId) {
      return jsonError("invoiceId is required", 400);
    }

    const updated = await allocateCreditNote(session.user.id, id, targetInvoiceId);

    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "credit-note.allocate",
      userId: session.user.id,
      businessId,
      invoiceId: id,
      metadata: {
        creditNoteNumber: creditNote.invoiceNumber,
        targetInvoiceId,
        targetInvoiceNumber: updated.invoiceNumber,
      },
      ip: getClientIp(req),
    });
    return jsonOk({ invoice: updated });
  } catch (e) {
    return handleApiError(e);
  }
}
