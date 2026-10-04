import { NextRequest } from "next/server";
import { portalSignQuote } from "@/server/shares-accept";
import { handleApiError, jsonOk, jsonError, getClientIp, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { requirePortalSession } from "@/server/portal-auth";
import { z } from "zod";

const signSchema = z.object({
  name: z.string().trim().min(1, "Name is required to sign").max(120),
  signatureDataUrl: z.string().trim().min(1, "Signature is required"),
  earlyStartConsent: z.boolean().optional(),
});

/**
 * POST /api/portal/quotes/[id]/sign
 * Authenticated client signs + accepts their own quotation from the portal.
 * Same acceptance core as the share-link path (audit, owner email, webhooks).
 */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const ctx = await requirePortalSession(req);
    if (!ctx) return jsonError("Unauthorized", 401);

    const rl = rateLimitHeaders(`portal-sign:${ctx.clientId}`, { limit: 10, windowMs: 60_000 });
    if (rl) return rl;

    const { id } = await params;
    const body = await readJson(req);
    const parsed = signSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Name and signature are required to sign.", 400, parsed.error.flatten().fieldErrors);
    }

    const result = await portalSignQuote(ctx, id, {
      name: parsed.data.name,
      signatureDataUrl: parsed.data.signatureDataUrl,
      ipAddress: getClientIp(req),
      userAgent: req.headers.get("user-agent")?.slice(0, 200) ?? null,
      earlyStartConsent: parsed.data.earlyStartConsent ?? false,
    });

    return jsonOk(result);
  } catch (e) {
    return handleApiError(e, { url: req.url, method: "POST" });
  }
}
