import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { tenantId } from "@/server/invoices";
import { recordCisDeduction } from "@/server/cis";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { z } from "zod";

const cisDeductionSchema = z.object({
  amountPence: z.number().int().positive(),
  rate: z.number().int().min(0).max(10000).optional(),
  deductionDate: z.string().optional(),
  notes: z.string().max(2000).optional(),
});

// POST /api/invoices/[id]/cis-deduction — record a CIS deduction on an invoice
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `cis-deduction:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 30, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await readJson(req);
    const parsed = cisDeductionSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid CIS deduction", 400, parsed.error.flatten().fieldErrors);
    }

    const deductionDate = parsed.data.deductionDate
      ? new Date(parsed.data.deductionDate)
      : new Date();
    if (Number.isNaN(deductionDate.getTime())) {
      return jsonError("Invalid deduction date", 400);
    }

    const deduction = await recordCisDeduction(
      session.user.id,
      id,
      parsed.data.amountPence,
      parsed.data.rate,
      deductionDate,
      parsed.data.notes,
    );

    const businessId = await tenantId(session.user.id);
    await writeAudit({
      action: "cis.deduction.record",
      userId: session.user.id,
      businessId,
      invoiceId: id,
      metadata: {
        deductionId: deduction.id,
        amountPence: deduction.amountPence,
        rate: deduction.rate,
      },
      ip: getClientIp(req),
    });

    return jsonOk({ deduction }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
