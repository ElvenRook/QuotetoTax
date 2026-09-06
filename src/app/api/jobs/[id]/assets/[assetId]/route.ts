import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { unassignAssetFromJob } from "@/server/assets";
import { handleApiError, jsonOk, getClientIp } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { requireBusinessId } from "@/server/business-id";

// DELETE /api/jobs/[id]/assets/[assetId] — unassign asset
export async function DELETE(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string; assetId: string }> },
) {
  try {
    const session = await requireApiUser();
    const { id, assetId } = await params;

    await unassignAssetFromJob(session.user.id, id, assetId);

    const businessId = await requireBusinessId(session.user.id);
    await writeAudit({
      action: "job.asset.unassign",
      userId: session.user.id,
      businessId,
      metadata: { jobId: id, assetId },
      ip: getClientIp(_req),
    });

    return jsonOk({ ok: true });
  } catch (e) {
    return handleApiError(e);
  }
}
