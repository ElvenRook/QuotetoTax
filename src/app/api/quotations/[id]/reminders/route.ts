import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { getQuoteFollowUpStatus } from "@/server/reminders";
import { handleApiError, jsonOk } from "@/server/api-utils";

// GET /api/quotations/[id]/reminders — automated follow-up schedule history
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();

    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "quotation:read");
    const { id } = await params;
    const reminders = await getQuoteFollowUpStatus(id, businessId);
    return jsonOk({ reminders });
  } catch (e) {
    return handleApiError(e);
  }
}
