import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { sendInvoiceEmail } from "@/server/email";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

const emailRequestSchema = z.object({
  to: z.string().email("Enter a valid email address").nullish(),
  subject: z.string().trim().max(200).nullish(),
  message: z.string().trim().max(10000).nullish(),
  isChaser: z.boolean().optional(),
});

// POST /api/invoices/[id]/email — send the invoice PDF to a client
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "invoice:update");
    const { id } = await params;

    const bucketKey = `email:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 10, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = emailRequestSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the email details", 400, parsed.error.flatten().fieldErrors);
    }

    const opts = {
      to: parsed.data.to ?? undefined,
      subject: parsed.data.subject ?? undefined,
      message: parsed.data.message ?? undefined,
      isChaser: parsed.data.isChaser,
    };
    const { record, payment } = await sendInvoiceEmail(session.user.id, businessId, id, opts);

    await writeAudit({
      action: "invoice.email.sent",
      userId: session.user.id,
      businessId,
      invoiceId: id,
      metadata: { emailRecordId: record.id, to: record.to, isChaser: opts.isChaser ?? false },
      ip: getClientIp(req),
    });

    return jsonOk({ emailRecord: record, payment });
  } catch (e) {
    return handleApiError(e);
  }
}