import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { db } from "@/server/db";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { intParam } from "@/lib/query";
import { serializeInvoice, INVOICE_INCLUDE } from "@/server/invoices";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:read");
    const { id } = await params;

    // Verify the recurring invoice exists and belongs to this business
    const recurring = await db.recurringInvoice.findFirst({ where: { id, businessId } });
    if (!recurring) {
      return handleApiError(new Error("Recurring invoice not found"));
    }

    const url = new URL(req.url);
    const page = intParam(url.searchParams.get("page"), 1, { min: 1, max: 1_000_000 });
    const limit = intParam(url.searchParams.get("limit"), 10, { min: 1, max: 100 });

    const [invoices, total] = await Promise.all([
      db.invoice.findMany({
        where: { generatedFromRecurringId: id, businessId },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: INVOICE_INCLUDE,
      }),
      db.invoice.count({ where: { generatedFromRecurringId: id, businessId } }),
    ]);

    return jsonOk({ invoices: invoices.map(serializeInvoice), total, page, limit });
  } catch (e) {
    return handleApiError(e);
  }
}
