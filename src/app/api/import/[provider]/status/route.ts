import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { getConnectionStatus, type OAuthProvider } from "@/server/oauth";
import { getProviderConfig } from "@/server/oauth";

const PROVIDERS: OAuthProvider[] = ["xero", "quickbooks", "freeagent"];

export async function GET(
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
    const status = await getConnectionStatus(businessId, provider);
    const config = getProviderConfig(provider);

    return jsonOk({
      ...status,
      configured: !!config,
    });
  } catch (e) {
    return handleApiError(e);
  }
}
