import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getInvoiceForOwner, updateInvoice, tenantId } from "@/server/invoices";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// GET /api/credit-notes/[id]
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const creditNote = await getInvoiceForOwner(session.user.id, id);
    if (creditNote.type !== "CREDIT_NOTE") {
      return jsonError("Not a credit note", 404);
    }
    return jsonOk({ creditNote });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/credit-notes/[id] — update a draft credit note
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const body = await readJson(req);

    const creditNote = await getInvoiceForOwner(session.user.id, id);
    if (creditNote.type !== "CREDIT_NOTE") {
      return jsonError("Not a credit note", 404);
    }

    const updated = await updateInvoice(session.user.id, id, {
      title: typeof body.title === "string" ? body.title : undefined,
      description: typeof body.description === "string" ? body.description : undefined,
    });

    const businessId = await tenantId(session.user.id);
    await writeAudit({
      action: "credit-note.update",
      userId: session.user.id,
      businessId,
      invoiceId: id,
      metadata: { invoiceNumber: updated.invoiceNumber },
      ip: getClientIp(req),
    });
    return jsonOk({ creditNote: updated });
  } catch (e) {
    return handleApiError(e);
  }
}
