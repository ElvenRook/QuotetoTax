import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { computeVat } from "@/server/vat";
import { requireBusinessId } from "@/server/business-id";
import { getClientIp, handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { z } from "zod";

const computeVatSchema = z.object({
  periodStart: z.string().min(1),
  periodEnd: z.string().min(1),
});

// POST /api/vat/compute — compute VAT for a period
export async function POST(req: NextRequest) {
  try {
    const session = await requireApiUser();

    const bucketKey = `vat-compute:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 10, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = computeVatSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const periodStart = new Date(parsed.data.periodStart);
    const periodEnd = new Date(parsed.data.periodEnd);
    if (Number.isNaN(periodStart.getTime()) || Number.isNaN(periodEnd.getTime())) {
      return jsonError("Invalid date format", 400);
    }

    const computation = await computeVat(session.user.id, periodStart, periodEnd);

    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "vat.compute",
      userId: session.user.id,
      businessId,
      metadata: {
        computationId: computation.id,
        periodStart: computation.periodStart,
        periodEnd: computation.periodEnd,
        netVatDuePence: computation.netVatDuePence,
      },
      ip: getClientIp(req),
    });

    return jsonOk({ computation }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
