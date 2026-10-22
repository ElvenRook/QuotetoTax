import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { getIntegrationConfigs } from "@/server/integrations";
import { getXeroPushHealth } from "@/server/xero-push";
import { getQboPushHealth } from "@/server/qbo-push";

// ---------------------------------------------------------------------------
// GET /api/settings/integrations — list all provider configs (safe output)
// plus Xero + QuickBooks push-sync health (feature flag + connection)
// ---------------------------------------------------------------------------

export async function GET() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:read");
    const [configs, xeroPush, qboPush] = await Promise.all([
      getIntegrationConfigs(orgCtx.businessId),
      getXeroPushHealth(orgCtx.businessId),
      getQboPushHealth(orgCtx.businessId),
    ]);
    return jsonOk({ configs, xeroPush, qboPush });
  } catch (e) {
    return handleApiError(e);
  }
}
