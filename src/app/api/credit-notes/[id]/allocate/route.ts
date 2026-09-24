import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getInvoiceForOwner, allocateCreditNote } from "@/server/invoices";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

const allocateSchema = z.object({
  invoiceId: z.string().min(1),
});

// POST /api/credit-notes/[id]/allocate — allocate a credit note against an invoice
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;
    const body = await readJson(req);

    const rl = rateLimitHeaders(`credit-note:${session.user.id}`, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const creditNote = await getInvoiceForOwner(session.user.id, businessId, id);
    if (creditNote.type !== "CREDIT_NOTE") {
      return jsonError("Not a credit note", 404);
    }

    const parsed = allocateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }
    const targetInvoiceId = parsed.data.invoiceId;

    const updated = await allocateCreditNote(businessId, id, targetInvoiceId, session.user.id);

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
