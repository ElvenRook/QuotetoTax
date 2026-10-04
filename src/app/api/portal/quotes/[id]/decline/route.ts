import { NextRequest } from "next/server";
import { portalDeclineQuote } from "@/server/shares-accept";
import { handleApiError, jsonOk, jsonError, getClientIp, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { requirePortalSession } from "@/server/portal-auth";
import { z } from "zod";

const declineSchema = z.object({
  name: z.string().trim().max(120).optional(),
  reason: z.string().trim().max(1000).optional(),
});

/**
 * POST /api/portal/quotes/[id]/decline
 * Authenticated client declines their own quotation from the portal.
 * Same acceptance core as the share-link path (audit, owner email, webhooks).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requirePortalSession(req);
    if (!ctx) return jsonError("Unauthorized", 401);

    const rl = rateLimitHeaders(`portal-decline:${ctx.clientId}`, { limit: 10, windowMs: 60_000 });
    if (rl) return rl;

    const { id } = await params;
    const body = await readJson(req);
    const parsed = declineSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid decline request", 400, parsed.error.flatten().fieldErrors);
    }

    const result = await portalDeclineQuote(ctx, id, {
      name: parsed.data.name,
      reason: parsed.data.reason,
      ipAddress: getClientIp(req),
      userAgent: req.headers.get("user-agent")?.slice(0, 200) ?? null,
    });

    return jsonOk(result);
  } catch (e) {
    return handleApiError(e, { url: req.url, method: "POST" });
  }
}
