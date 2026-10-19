import { NextRequest } from "next/server";
import { acceptQuote, getShareLink } from "@/server/shares";
import { acceptVariationViaShare } from "@/server/variations";
import { broadcast } from "@/server/broadcast";
import { handleApiError, jsonOk, jsonError, getClientIp, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { z } from "zod";

const acceptSchema = z.object({
  name: z.string().trim().min(1, "Name is required to accept").max(120),
});

// POST /api/share/[token]/accept — customer accepts a quotation via share link.
// Public route (no auth): the token IS the capability.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const rl = rateLimitHeaders(`share-accept:${token}`, { limit: 10, windowMs: 60_000 }); if (rl) return rl;

    const body = await readJson(req);
    const parsed = acceptSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Name is required to accept.", 400, parsed.error.flatten().fieldErrors);
    }

    const ipAddress = getClientIp(req);
    const userAgent = req.headers.get("user-agent")?.slice(0, 200) ?? null;

    // Dispatch on document type: variation links approve a change order
    // (money path lives in src/server/variations.ts); everything else is the
    // quotation acceptance flow.
    const link = await getShareLink(token);
    if (link.documentType === "VARIATION") {
      const result = await acceptVariationViaShare(token, { name: parsed.data.name, ipAddress, userAgent });
      broadcast(link.businessId, { type: "data-changed", domain: "jobs", id: result.jobId });
      return jsonOk(result);
    }

    const result = await acceptQuote(token, {
      name: parsed.data.name,
      ipAddress,
      userAgent,
    });

    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
