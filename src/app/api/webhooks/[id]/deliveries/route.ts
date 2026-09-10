import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { handleApiError, jsonOk } from "@/server/api-utils";
import { getWebhookDeliveries } from "@/server/webhooks";

/** GET /api/webhooks/[id]/deliveries — get delivery history */
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "settings:read");
    const { id } = await params;
    const deliveries = await getWebhookDeliveries(org.businessId, id);
    return jsonOk(deliveries);
  } catch (e) {
    return handleApiError(e);
  }
}
