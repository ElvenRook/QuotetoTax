import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { jsonError } from "@/server/api-utils";
import { exchangeCodeForTokens, type OAuthProvider } from "@/server/oauth";
import { log } from "@/lib/log";

const PROVIDERS: OAuthProvider[] = ["xero", "quickbooks", "freeagent"];

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider: providerParam } = await params;
    const provider = providerParam as OAuthProvider;

    if (!PROVIDERS.includes(provider)) {
      return jsonError("Invalid provider", 400);
    }

    const { businessId } = await requireOrg();

    // Extract code and state from query parameters
    const searchParams = request.nextUrl.searchParams;
    const code = searchParams.get("code");
    const state = searchParams.get("state");
    const error = searchParams.get("error");

    if (error) {
      log("warn", "oauth.callback_error", { provider, error });
      const appUrl = process.env.APP_URL || "http://localhost:3000";
      return Response.redirect(
        `${appUrl}/import?error=${encodeURIComponent(`Authorization denied: ${error}`)}`,
      );
    }

    if (!code || !state) {
      return jsonError("Missing authorization code or state", 400);
    }

    // Exchange the authorization code for tokens
    const { providerUserId } = await exchangeCodeForTokens(
      businessId,
      provider,
      code,
      state,
    );

    log("info", "oauth.callback_success", { provider, businessId, providerUserId });

    // Redirect to the import page with success message
    const appUrl = process.env.APP_URL || "http://localhost:3000";
    return Response.redirect(
      `${appUrl}/import?connected=${provider}`,
    );
  } catch (e) {
    log("error", "oauth.callback_exception", { error: String(e) });
    const appUrl = process.env.APP_URL || "http://localhost:3000";
    return Response.redirect(
      `${appUrl}/import?error=${encodeURIComponent(`Connection failed: ${String(e)}`)}`,
    );
  }
}
