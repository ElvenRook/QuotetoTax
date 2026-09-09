import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorize } from "@/server/rbac";
import { disposeAsset } from "@/server/assets";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";

// POST /api/assets/[id]/dispose
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { session, businessId, role } = await requireOrg();
    authorize(role, "asset:update");
    const { id } = await params;

    const asset = await disposeAsset(session.user.id, businessId, id, new Date());

    await writeAudit({
      action: "asset.dispose",
      userId: session.user.id,
      businessId,
      metadata: { assetId: id },
      ip: getClientIp(_req),
    });

    return jsonOk({ asset });
  } catch (e) {
    return handleApiError(e);
  }
}
