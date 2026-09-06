import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { disposeAsset } from "@/server/assets";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { requireBusinessId } from "@/server/business-id";

// POST /api/assets/[id]/dispose
export async function POST(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const asset = await disposeAsset(session.user.id, id, new Date());

    const businessId = await requireBusinessId(session.user.id);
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
