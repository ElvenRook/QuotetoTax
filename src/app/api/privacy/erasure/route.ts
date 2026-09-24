import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { redactClientData } from "@/server/invoices";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

const erasureSchema = z.object({ clientId: z.string().min(1) });

// POST /api/privacy/erasure — UK GDPR right to erasure for a client
// HMRC 6-year record-keeping overrides erasure: invoices keep their financial
// records but all personal data is removed/redacted.
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "client:delete");
    const body = await readJson(req);
    const parsed = erasureSchema.safeParse(body);
    if (!parsed.success) return jsonError("A client is required", 400, parsed.error.flatten().fieldErrors);

    const bucketKey = `erasure:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 10, windowMs: 60_000 }); if (rl) return rl;

    const result = await redactClientData(session.user.id, businessId, parsed.data.clientId);
    await writeAudit({
      action: "privacy.client.erased",
      userId: session.user.id,
      businessId,
      metadata: { clientId: parsed.data.clientId },
      ip: getClientIp(req),
    });
    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}