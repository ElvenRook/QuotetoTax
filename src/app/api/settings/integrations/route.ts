import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { getIntegrationConfigs } from "@/server/integrations";
import { getXeroPushHealth } from "@/server/xero-push";

// ---------------------------------------------------------------------------
// GET /api/settings/integrations — list all provider configs (safe output)
// plus Xero push-sync health (feature flag + connection + write scopes)
// ---------------------------------------------------------------------------

export async function GET() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:read");
    const [configs, xeroPush] = await Promise.all([
      getIntegrationConfigs(orgCtx.businessId),
      getXeroPushHealth(orgCtx.businessId),
    ]);
    return jsonOk({ configs, xeroPush });
  } catch (e) {
    return handleApiError(e);
  }
}
