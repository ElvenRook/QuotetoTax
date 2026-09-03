import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/server/session";
import { sendInvoiceEmail } from "@/server/email";
import { tenantId } from "@/server/invoices";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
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
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `email:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 10, windowMs: 60_000 })) {
      return jsonError("Too many emails sent. Please wait a moment and try again.", 429);
    }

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
    const { record } = await sendInvoiceEmail(session.user.id, id, opts);

    const businessId = await tenantId(session.user.id);
    await writeAudit({
      action: "invoice.email.sent",
      userId: session.user.id,
      businessId,
      invoiceId: id,
      metadata: { emailRecordId: record.id, to: record.to, isChaser: opts.isChaser ?? false },
      ip: getClientIp(req),
    });

    return jsonOk({ emailRecord: record });
  } catch (e) {
    return handleApiError(e);
  }
}