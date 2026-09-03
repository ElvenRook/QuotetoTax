import { NextRequest } from "next/server";
import { z } from "zod";
import { requireApiUser } from "@/server/session";
import { exportClientData, tenantId } from "@/server/invoices";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

const erasureSchema = z.object({ clientId: z.string().min(1) });

// POST /api/privacy/export — Subject Access Request export of a client's data
export async function POST(req: NextRequest) {
  try {
    const session = await requireApiUser();
    const body = await readJson(req);
    const parsed = erasureSchema.safeParse(body);
    if (!parsed.success) return jsonError("A client is required", 400, parsed.error.flatten().fieldErrors);

    const bucketKey = `export:${session.user.id}`;
    if (!rateLimit(bucketKey, { limit: 10, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const data = await exportClientData(session.user.id, parsed.data.clientId);
    const businessId = await tenantId(session.user.id);
    await writeAudit({
      action: "privacy.export",
      userId: session.user.id,
      businessId,
      metadata: { clientId: parsed.data.clientId },
      ip: getClientIp(req),
    });
    return jsonOk(data);
  } catch (e) {
    return handleApiError(e);
  }
}