import { NextRequest } from "next/server";
import { acceptQuote } from "@/server/shares";
import { handleApiError, jsonOk, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { z } from "zod";

const acceptSchema = z.object({
  name: z.string().trim().min(1, "Name is required to accept").max(120),
});

// POST /api/share/[token]/accept — customer accepts a quotation via share link.
// Public route (no auth): the token IS the capability.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    if (!rateLimit(`share-accept:${token}`, { limit: 10, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await req.json();
    const parsed = acceptSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Name is required to accept.", 400, parsed.error.flatten().fieldErrors);
    }

    const result = await acceptQuote(token, {
      name: parsed.data.name,
      ipAddress: getClientIp(req),
      userAgent: req.headers.get("user-agent")?.slice(0, 200) ?? null,
    });

    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
