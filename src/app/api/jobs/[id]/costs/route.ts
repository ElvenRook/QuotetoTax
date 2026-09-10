import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { addCostEntry } from "@/server/job-costing";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { rateLimitHeaders } from "@/server/rate-limit";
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
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const { id } = await params;

    const bucketKey = `job-cost:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 60, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = addCostSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid cost entry", 400, parsed.error.flatten().fieldErrors);
    }

    const entry = await addCostEntry(session.user.id, businessId, id, {
      ...parsed.data,
      date: parsed.data.date ? new Date(parsed.data.date) : undefined,
    });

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
