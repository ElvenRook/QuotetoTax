import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { addCostEntry } from "@/server/job-costing";
import { tenantId } from "@/server/quotations";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimit } from "@/server/rate-limit";
import { z } from "zod";

const addCostSchema = z.object({
  type: z.enum(["LABOUR", "MATERIAL", "EQUIPMENT", "SUBCONTRACTOR", "TRAVEL", "DISPOSAL", "OTHER"]),
  description: z.string().min(1).max(500),
  amountPence: z.number().int().positive(),
  date: z.string().optional(),
  category: z.string().max(200).optional(),
  notes: z.string().max(2000).optional(),
  assetId: z.string().optional(),
});

// POST /api/jobs/[id]/costs — add cost entry
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const bucketKey = `job-cost:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 60, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await readJson(req);
    const parsed = addCostSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid cost entry", 400, parsed.error.flatten().fieldErrors);
    }

    const entry = await addCostEntry(session.user.id, id, {
      ...parsed.data,
      date: parsed.data.date ? new Date(parsed.data.date) : undefined,
    });

    const businessId = await tenantId(session.user.id);
    await writeAudit({
      action: "job-cost.create",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, entryId: entry.id, type: entry.type },
      ip: getClientIp(req),
    });

    return jsonOk({ entry }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
