import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { updateTaxQuarterStatus } from "@/server/tax-quarters";
import { handleApiError, jsonOk, readJson, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { getClientIp } from "@/server/api-utils";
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
    const session = await requireApiUser();
    const { id } = await params;
    const body = await readJson(req);
    const parsed = statusSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Invalid status", 400, parsed.error.flatten().fieldErrors);
    }

    const quarter = await updateTaxQuarterStatus(session.user.id, id, parsed.data.status);
    await writeAudit({
      action: "tax-quarter.update-status",
      businessId: null,
      userId: session.user.id,
      ip: getClientIp(req),
      metadata: { quarterId: id, status: parsed.data.status },
    });

    return jsonOk(quarter);
  } catch (e) {
    return handleApiError(e);
  }
}
