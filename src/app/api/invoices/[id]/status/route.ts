import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { setInvoiceStatus, tenantId } from "@/server/invoices";
import { invoiceStatusSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

// POST /api/invoices/[id]/status — send (issue) or void an invoice
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `status:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 30, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await readJson(req);
    const parsed = invoiceStatusSchema.safeParse(body);
    if (!parsed.success) return jsonError("Invalid status", 400, parsed.error.flatten().fieldErrors);

    const invoice = await setInvoiceStatus(session.user.id, id, parsed.data.status, {
      issuedAt: parsed.data.issuedAt,
      voidReason: parsed.data.voidReason,
    });

    const businessId = await tenantId(session.user.id);
    await writeAudit({
      action: `invoice.status.${invoice.status.toLowerCase()}`,
      userId: session.user.id,
      businessId,
      invoiceId: invoice.id,
      metadata: { invoiceNumber: invoice.invoiceNumber, status: invoice.status },
      ip: getClientIp(req),
    });
    return jsonOk({ invoice });
  } catch (e) {
    return handleApiError(e);
  }
}