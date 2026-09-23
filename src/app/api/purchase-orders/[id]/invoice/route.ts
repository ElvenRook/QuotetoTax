import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { matchInvoice, unmatchInvoice } from "@/server/purchase-orders";
import { z } from "zod";

const LinkSchema = z.object({
  invoiceId: z.string().min(1, "Invoice ID is required"),
});

/** PATCH /api/purchase-orders/[id]/invoice — link an invoice to a PO */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "job:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`po-invoice:${org.memberId}`, { limit: 20, windowMs: 60_000 });
    if (rl) return rl;

    const body = await readJson(req);
    const parsed = LinkSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 422, parsed.error.flatten().fieldErrors);
    }

    const po = await matchInvoice(
      org.businessId,
      id,
      parsed.data.invoiceId,
      org.session.user.id,
      org.session.user.name ?? "User",
    );

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "purchase_order.invoice_linked",
      metadata: { entity: "PurchaseOrder", entityId: id, invoiceId: parsed.data.invoiceId },
    });

    return jsonOk(po);
  } catch (e) {
    return handleApiError(e);
  }
}

/** DELETE /api/purchase-orders/[id]/invoice — unlink invoice from a PO */
export async function DELETE(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "job:update");
    const { id } = await params;

    const rl = rateLimitHeaders(`po-invoice:${org.memberId}`, { limit: 20, windowMs: 60_000 });
    if (rl) return rl;

    const po = await unmatchInvoice(
      org.businessId,
      id,
      org.session.user.id,
      org.session.user.name ?? "User",
    );

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "purchase_order.invoice_unlinked",
      metadata: { entity: "PurchaseOrder", entityId: id },
    });

    return jsonOk(po);
  } catch (e) {
    return handleApiError(e);
  }
}
