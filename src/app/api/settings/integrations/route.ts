import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { getIntegrationConfigs } from "@/server/integrations";

// ---------------------------------------------------------------------------
// GET /api/settings/integrations — list all provider configs (safe output)
// ---------------------------------------------------------------------------

export async function GET() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:read");
    const configs = await getIntegrationConfigs(orgCtx.businessId);
    return jsonOk({ configs });
  } catch (e) {
    return handleApiError(e);
  }
}
