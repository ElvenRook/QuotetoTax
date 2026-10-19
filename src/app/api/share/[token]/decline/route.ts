import { NextRequest } from "next/server";
import { declineQuote, getShareLink } from "@/server/shares";
import { declineVariationViaShare } from "@/server/variations";
import { broadcast } from "@/server/broadcast";
import { handleApiError, jsonOk, jsonError, getClientIp, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { z } from "zod";

const declineSchema = z.object({
  name: z.string().trim().max(120).optional(),
  reason: z.string().trim().max(1000).optional(),
});

// POST /api/share/[token]/decline — customer declines a quotation via share link.
// Public route (no auth): the token IS the capability.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const rl = rateLimitHeaders(`share-decline:${token}`, { limit: 10, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = declineSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const ipAddress = getClientIp(req);
    const userAgent = req.headers.get("user-agent")?.slice(0, 200) ?? null;

    const link = await getShareLink(token);
    if (link.documentType === "VARIATION") {
      const result = await declineVariationViaShare(token, {
        name: parsed.data.name,
        reason: parsed.data.reason,
        ipAddress,
        userAgent,
      });
      broadcast(link.businessId, { type: "data-changed", domain: "jobs", id: result.jobId });
      return jsonOk(result);
    }

    const result = await declineQuote(token, {
      name: parsed.data.name,
      reason: parsed.data.reason,
      ipAddress,
      userAgent,
    });

    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
