import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { declineVariation } from "@/server/variations";
import { variationDeclineSchema } from "@/lib/validators";
import { handleApiError, jsonOk, jsonError, getClientIp, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { broadcast } from "@/server/broadcast";

const declineSchema = variationDeclineSchema.extend({
  name: z.string().trim().max(120).optional(),
});

// POST /api/jobs/[id]/variations/[variationId]/decline — owner records the
// customer's refusal in person. No cost side: the quotation is untouched.
// Audit + webhook are written by the DAO with the actionor's context.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string; variationId: string }> },
) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "job:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id, variationId } = await params;

    const body = await readJson(req);
    const parsed = declineSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const result = await declineVariation(
      businessId,
      variationId,
      {
        name: parsed.data.name,
        reason: parsed.data.reason,
        ipAddress: getClientIp(req),
        userAgent: req.headers.get("user-agent")?.slice(0, 200) ?? null,
      },
      { source: "owner", actorId: session.user.id },
    );
    broadcast(businessId, { type: "data-changed", domain: "jobs", id });
    return jsonOk({ variation: result });
  } catch (e) {
    return handleApiError(e);
  }
}
