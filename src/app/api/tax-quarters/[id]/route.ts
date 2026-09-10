import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { updateTaxQuarterStatus } from "@/server/tax-quarters";
import { handleApiError, jsonOk, readJson, jsonError, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { z } from "zod";

const statusSchema = z.object({
  status: z.enum(["OPEN", "CURRENT", "CLOSED", "SUBMITTED"]),
});

// PATCH /api/tax-quarters/[id] — update quarter status
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  try {
    const orgCtx = await requireOrg();

    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "tax:update");
    const { id } = await params;
    const body = await readJson(req);
    const parsed = statusSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid status", 400, parsed.error.flatten().fieldErrors);
    }

    const quarter = await updateTaxQuarterStatus(session.user.id, businessId, id, parsed.data.status);
    await writeAudit({
      action: "tax-quarter.update-status",
      businessId,
      userId: session.user.id,
      ip: getClientIp(req),
      metadata: { quarterId: id, status: parsed.data.status },
    });

    return jsonOk(quarter);
  } catch (e) {
    return handleApiError(e);
  }
}
