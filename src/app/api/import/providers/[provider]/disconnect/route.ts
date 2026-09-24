import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { disconnectProvider, type OAuthProvider } from "@/server/oauth";
import { rateLimitHeaders } from "@/server/rate-limit";

const PROVIDERS: OAuthProvider[] = ["xero", "quickbooks", "freeagent"];

export async function POST(
  _request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider: providerParam } = await params;
    const provider = providerParam as OAuthProvider;

    if (!PROVIDERS.includes(provider)) {
      return jsonError("Invalid provider", 400);
    }

    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:manage");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    await disconnectProvider(orgCtx.businessId, provider);

    return jsonOk({ disconnected: true });
  } catch (e) {
    return handleApiError(e);
  }
}
