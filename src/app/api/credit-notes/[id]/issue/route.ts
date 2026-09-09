import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { issueCreditNote } from "@/server/invoices";
import { getClientIp, handleApiError, jsonOk } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/credit-notes/[id]/issue — issue a draft credit note
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { session, businessId, role } = await requireOrg();
    authorize(role, "invoice:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`credit-note:${session.user.id}`, { limit: 20, windowMs: 60_000 }); if (rl) return rl;

    const creditNote = await issueCreditNote(businessId, id, session.user.id);

    await writeAudit({
      action: "credit-note.issue",
      userId: session.user.id,
      businessId,
      invoiceId: id,
      metadata: { creditNoteNumber: creditNote.invoiceNumber },
      ip: getClientIp(_req),
    });
    return jsonOk({ creditNote });
  } catch (e) {
    return handleApiError(e);
  }
}
