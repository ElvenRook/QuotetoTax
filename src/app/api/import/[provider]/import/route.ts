import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { getValidAccessToken, type OAuthProvider } from "@/server/oauth";
import { importFromXero } from "@/server/import/xero";
import { importFromQuickBooks } from "@/server/import/quickbooks";
import { importFromFreeAgent } from "@/server/import/freeagent";
import { z } from "zod";
import { log } from "@/lib/log";

const PROVIDERS: OAuthProvider[] = ["xero", "quickbooks", "freeagent"];

const importBodySchema = z.object({
  confirm: z.boolean().optional(),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ provider: string }> },
) {
  try {
    const { provider: providerParam } = await params;
    const provider = providerParam as OAuthProvider;

    if (!PROVIDERS.includes(provider)) {
      return jsonError("Invalid provider. Must be xero, quickbooks, or freeagent.", 400);
    }

    const { businessId, orgId, session } = await requireOrg();
    const userId = session.user.id;
    const rawBody = await readJson(request);
    const body = importBodySchema.parse(rawBody);

    // Verify we have a valid connection first
    try {
      await getValidAccessToken(businessId, provider);
    } catch {
      return jsonError(`Not connected to ${provider}. Please connect first.`, 400);
    }

    if (!body.confirm) {
      // Dry-run: return a preview of what would be imported
      // For OAuth imports, we show a confirmation dialog instead of CSV preview
      return jsonOk({
        preview: {
          provider,
          type: "oauth",
          message: `This will import your data from ${provider.charAt(0).toUpperCase() + provider.slice(1)}. All existing data will be preserved — new records will be added.`,
        },
        requiresConfirm: true,
      });
    }

    // Perform the actual import
    let result;
    switch (provider) {
      case "xero":
        result = await importFromXero(businessId, orgId, userId);
        break;
      case "quickbooks":
        result = await importFromQuickBooks(businessId, orgId, userId);
        break;
      case "freeagent":
        result = await importFromFreeAgent(businessId, orgId, userId);
        break;
      default:
        return jsonError("Provider not implemented", 501);
    }

    log("info", `import.${provider}_complete`, { businessId, result });

    return jsonOk(result);
  } catch (e) {
    return handleApiError(e);
  }
}
