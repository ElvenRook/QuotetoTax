import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { getInvoiceForOwner, updateInvoice, tenantId } from "@/server/invoices";
import { invoicePatchSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// GET /api/invoices/[id]
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const invoice = await getInvoiceForOwner(session.user.id, id);
    return jsonOk({ invoice });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/invoices/[id] — edit a DRAFT invoice (fields + line items)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `invoice:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 60, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await readJson(req);
    const parsed = invoicePatchSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid invoice", 400, parsed.error.flatten().fieldErrors);
    }

    const lineItems = parsed.data.lineItems?.map((li) => ({
      description: li.description,
      quantity: li.quantity,
      unit: li.unit,
      unitCostPence: li.unitCostPence ?? null,
      labourHours: li.labourHours ?? null,
      labourRatePencePerHour: li.labourRatePencePerHour ?? null,
      vatRateBp: li.vatRateBp,
      isConfirmed: li.isConfirmed,
      isAiSuggested: li.isAiSuggested,
      isManual: li.isManual,
    }));

    const invoice = await updateInvoice(session.user.id, id, parsed.data, lineItems, { revise: parsed.data.revise ?? false });
    const businessId = await tenantId(session.user.id);
    await writeAudit({
      action: "invoice.update",
      userId: session.user.id,
      businessId,
      invoiceId: invoice.id,
      metadata: { invoiceNumber: invoice.invoiceNumber, revision: invoice.revision },
      ip: getClientIp(req),
    });
    return jsonOk({ invoice });
  } catch (e) {
    return handleApiError(e);
  }
}