import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { db } from "@/server/db";
import { requireBusinessId } from "@/server/business-id";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { intParam } from "@/lib/query";
import { serializeInvoice } from "@/server/invoices";

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;
    const businessId = await requireBusinessId(session.user.id);

    // Verify the recurring invoice exists and belongs to this business
    const recurring = await db.recurringInvoice.findFirst({ where: { id, businessId } });
    if (!recurring) {
      return handleApiError(new Error("Recurring invoice not found"));
    }

    const url = new URL(req.url);
    const page = intParam(url.searchParams.get("page"), 1, { min: 1 });
    const limit = intParam(url.searchParams.get("limit"), 10, { min: 1 });

    const [invoices, total] = await Promise.all([
      db.invoice.findMany({
        where: { generatedFromRecurringId: id },
        orderBy: { createdAt: "desc" },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          client: { select: { id: true, name: true, companyName: true, email: true, phone: true, addressLine1: true, addressLine2: true, city: true, county: true, postcode: true } },
          sourceQuotation: { select: { id: true, quoteNumber: true, title: true } },
          creditNoteOf: { select: { id: true, invoiceNumber: true } },
          creditNotes: { select: { id: true, invoiceNumber: true, grandTotalPence: true, status: true, issuedAt: true }, where: { status: { not: "VOID" } } },
          lineItems: { orderBy: { sortOrder: "asc" } },
          payments: { orderBy: { receivedAt: "asc" } },
        },
      }),
      db.invoice.count({ where: { generatedFromRecurringId: id } }),
    ]);

    return jsonOk({ invoices: invoices.map(serializeInvoice), total, page, limit });
  } catch (e) {
    return handleApiError(e);
  }
}
