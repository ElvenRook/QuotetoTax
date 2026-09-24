import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { createAuthorizationUrl, type OAuthProvider } from "@/server/oauth";

const PROVIDERS: OAuthProvider[] = ["xero", "quickbooks", "freeagent"];

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider: providerParam } = await params;
    const provider = providerParam as OAuthProvider;

    if (!PROVIDERS.includes(provider)) {
      return jsonError("Invalid provider. Must be xero, quickbooks, or freeagent.", 400);
    }

    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:manage");
    const url = await createAuthorizationUrl(orgCtx.businessId, provider);

    return jsonOk({ url });
  } catch (e) {
    return handleApiError(e);
  }
}
