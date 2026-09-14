import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { disconnectProvider, type OAuthProvider } from "@/server/oauth";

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

    const { businessId } = await requireOrg();
    await disconnectProvider(businessId, provider);

    return jsonOk({ disconnected: true });
  } catch (e) {
    return handleApiError(e);
  }
}
