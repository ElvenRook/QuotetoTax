import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getInvoiceForOwner, updateInvoice } from "@/server/invoices";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { db } from "@/server/db";
import type { InvoiceLineItemInput } from "@/server/invoices";
import { invoicePatchSchema } from "@/lib/validators";
import { rateLimitHeaders } from "@/server/rate-limit";

// GET /api/credit-notes/[id]
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:read");
    const { id } = await params;
    const creditNote = await getInvoiceForOwner(session.user.id, businessId, id);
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
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const _rl = rateLimitHeaders(`mut:patch:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);

    const creditNote = await getInvoiceForOwner(session.user.id, businessId, id);
    if (creditNote.type !== "CREDIT_NOTE") {
      return jsonError("Not a credit note", 404);
    }
    if (creditNote.status !== "DRAFT") {
      return jsonError("Only draft credit notes can be edited", 400);
    }

    const parsed = invoicePatchSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const lineItems: InvoiceLineItemInput[] | undefined = Array.isArray(parsed.data.lineItems)
      ? parsed.data.lineItems.map((li) => ({
          description: li.description ?? "",
          quantity: li.quantity ?? 1,
          unit: li.unit ?? "",
          unitCostPence: li.unitCostPence != null ? Number(li.unitCostPence) : null,
          labourHours: li.labourHours != null ? Number(li.labourHours) : null,
          labourRatePencePerHour: li.labourRatePencePerHour != null ? Number(li.labourRatePencePerHour) : null,
          vatRateBp: li.vatRateBp ?? 2000,
          isManual: li.isManual !== false,
          isAiSuggested: li.isAiSuggested ?? false,
          isConfirmed: li.isConfirmed !== false,
        }))
      : undefined;

    const updated = await updateInvoice(
      businessId,
      id,
      {
        title: parsed.data.title,
        description: parsed.data.description,
        creditNoteReason: typeof parsed.data.description === "string" ? parsed.data.description : undefined,
      },
      session.user.id,
      lineItems,
    );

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

// DELETE /api/credit-notes/[id] — delete a draft credit note
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:delete");
    const _rl = rateLimitHeaders(`mut:delete:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;

    const creditNote = await getInvoiceForOwner(session.user.id, businessId, id);
    if (creditNote.type !== "CREDIT_NOTE") {
      return jsonError("Not a credit note", 404);
    }
    if (creditNote.status !== "DRAFT") {
      return jsonError("Only draft credit notes can be deleted", 400);
    }

    // Audit BEFORE the hard delete: the SetNull FK preserves the row and
    // nulls invoiceId; writing after the delete would FK-fail (D-03).
    await writeAudit({
      action: "credit-note.delete",
      userId: session.user.id,
      businessId,
      invoiceId: id,
      metadata: { invoiceNumber: creditNote.invoiceNumber },
      ip: getClientIp(_req),
    });

    // Cascade deletes line items via Prisma relation
    await db.invoice.delete({ where: { id, businessId } });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
