import { NextRequest } from "next/server";
import { declineQuote } from "@/server/shares";
import { handleApiError, jsonOk, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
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
    if (!rateLimit(`share-decline:${token}`, { limit: 10, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await req.json();
    const parsed = declineSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid input", 400, parsed.error.flatten().fieldErrors);
    }

    const result = await declineQuote(token, {
      name: parsed.data.name,
      reason: parsed.data.reason,
      ipAddress: getClientIp(req),
      userAgent: req.headers.get("user-agent")?.slice(0, 200) ?? null,
    });

    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
