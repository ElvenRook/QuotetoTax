import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { convertJobToInvoice } from "@/server/job-costing";
import { tenantId } from "@/server/quotations";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimit } from "@/server/rate-limit";
import { z } from "zod";

const createInvoiceSchema = z.object({
  profitMarginBp: z.number().int().min(0).max(100_000).optional(),
  paymentDueDays: z.number().int().min(1).max(365).optional(),
});

// POST /api/jobs/[id]/create-invoice — convert job to invoice
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `job-invoice:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 10, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await readJson(req);
    const parsed = createInvoiceSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid request", 400, parsed.error.flatten().fieldErrors);
    }

    const result = await convertJobToInvoice(session.user.id, id, parsed.data);

    const businessId = await tenantId(session.user.id);
    await writeAudit({
      action: "job.convert-to-invoice",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, invoiceId: result.invoiceId, invoiceNumber: result.invoiceNumber },
      ip: getClientIp(req),
    });

    return jsonOk(result, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
