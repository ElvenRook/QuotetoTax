import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getInvoiceForOwner, updateInvoice } from "@/server/invoices";
import { invoicePatchSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// GET /api/invoices/[id]
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:read");
    const { id } = await params;
    const invoice = await getInvoiceForOwner(session.user.id, businessId, id);
    return jsonOk({ invoice });
  } catch (e) {
    return handleApiError(e);
  }
}

// PATCH /api/invoices/[id] — edit a DRAFT invoice (fields + line items)
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;

    const bucketKey = `invoice:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 60, windowMs: 60_000 }); if (rl) return rl;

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

    const invoice = await updateInvoice(businessId, id, parsed.data, session.user.id, lineItems, { revise: parsed.data.revise ?? false });
    await writeAudit({
      action: "invoice.update",
      userId: session.user.id,
      businessId,
      invoiceId: invoice.id,
      metadata: { invoiceNumber: invoice.invoiceNumber, revision: invoice.revision },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "invoices", id: invoice.id });
    return jsonOk({ invoice });
  } catch (e) {
    return handleApiError(e);
  }
}