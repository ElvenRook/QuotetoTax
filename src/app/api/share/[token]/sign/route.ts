import { NextRequest } from "next/server";
import { signQuote } from "@/server/shares";
import { handleApiError, jsonOk, jsonError, getClientIp } from "@/server/api-utils";
import { rateLimit } from "@/server/rate-limit";
import { z } from "zod";

const signSchema = z.object({
  name: z.string().trim().min(1, "Name is required to sign").max(120),
  signatureDataUrl: z.string().trim().min(1, "Signature is required"),
  earlyStartConsent: z.boolean().optional(),
});

// POST /api/share/[token]/sign — customer signs a quotation via share link.
// Public route (no auth): the token IS the capability.
export async function POST(req: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    if (!rateLimit(`share-sign:${token}`, { limit: 10, windowMs: 60_000 })) {
      return jsonError("Too many requests. Please try again shortly.", 429);
    }

    const body = await req.json();
    const parsed = signSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Name and signature are required to sign.", 400, parsed.error.flatten().fieldErrors);
    }

    const result = await signQuote(token, {
      name: parsed.data.name,
      signatureDataUrl: parsed.data.signatureDataUrl,
      ipAddress: getClientIp(req),
      userAgent: req.headers.get("user-agent")?.slice(0, 200) ?? null,
      earlyStartConsent: parsed.data.earlyStartConsent ?? false,
    });

    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
