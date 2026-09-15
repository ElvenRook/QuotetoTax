import { requireOrg } from "@/server/org";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { getIntegrationConfigs } from "@/server/integrations";

// ---------------------------------------------------------------------------
// GET /api/settings/integrations — list all provider configs (safe output)
// ---------------------------------------------------------------------------

export async function GET() {
  try {
    const { businessId } = await requireOrg();
    const configs = await getIntegrationConfigs(businessId);
    return jsonOk({ configs });
  } catch (e) {
    return handleApiError(e);
  }
}
