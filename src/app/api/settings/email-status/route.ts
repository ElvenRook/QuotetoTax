import { NextRequest } from "next/server";

import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { emailStatusForBusiness } from "@/server/email-transport";
import { isInstallerManaged } from "@/lib/env";
import { jsonOk, handleApiError } from "@/server/api-utils";

// GET /api/settings/email-status — which provider this business's document
// mail uses (stored account, instance EMAIL_* fallback, or none).
export async function GET(_req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "settings:read");
    return jsonOk({
      status: await emailStatusForBusiness(orgCtx.businessId),
      installerManaged: isInstallerManaged(),
    });
  } catch (e) {
    return handleApiError(e, { url: "/api/settings/email-status", method: "GET" });
  }
}
