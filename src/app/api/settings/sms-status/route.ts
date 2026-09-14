import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { smsStatus } from "@/server/sms-transport";

// GET /api/settings/sms-status
export async function GET() {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:read");

    const status = smsStatus();
    return jsonOk({ status });
  } catch (e) {
    return handleApiError(e);
  }
}
