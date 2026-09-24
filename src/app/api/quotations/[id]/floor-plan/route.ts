import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError, requireContentLength } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { uploadFloorPlan, getFloorPlan, getFloorPlanImage, deleteFloorPlan } from "@/server/floor-plans";

/** POST /api/quotations/[id]/floor-plan — upload a floor plan image/PDF */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "floorPlan:create");
    const { id } = await params;

    // Rate limit: 10 uploads per minute
    const rl = rateLimitHeaders(`floor-plan:${org.memberId}`, { limit: 10, windowMs: 60_000 });
    if (rl) return rl;

    // Pre-check before formData() buffers the body: 20 MB file + 64 KB overhead
    const reject = requireContentLength(req, 20 * 1024 * 1024 + 64 * 1024);
    if (reject) return reject;

    const form = await req.formData();
    const file = form.get("file");
    if (!file || !(file instanceof File)) {
      return jsonError("No file provided", 400);
    }

    const floorPlan = await uploadFloorPlan(org.businessId, id, file);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "floor_plan.uploaded",
      metadata: { entity: "FloorPlan", entityId: floorPlan.id, quotationId: id, filename: floorPlan.originalFilename, size: floorPlan.sizeBytes },
    });

    return jsonOk(floorPlan);
  } catch (e) {
    return handleApiError(e);
  }
}

/** GET /api/quotations/[id]/floor-plan — get floor plan metadata or image */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "floorPlan:read");
    const { id } = await params;

    const url = new URL(req.url);
    const serveImage = url.searchParams.get("image");

    if (serveImage) {
      // Serve the actual image bytes
      const { buffer, mimeType } = await getFloorPlanImage(org.businessId, serveImage);
      return new Response(new Uint8Array(buffer), {
        headers: {
          "Content-Type": mimeType,
          "Cache-Control": "private, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const floorPlan = await getFloorPlan(org.businessId, id);
    return jsonOk(floorPlan);
  } catch (e) {
    return handleApiError(e);
  }
}

/** DELETE /api/quotations/[id]/floor-plan — delete the floor plan */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const org = await requireOrg();
    authorizeOrg(org, "floorPlan:delete");
    const { id } = await params;
    const _rl = rateLimitHeaders(`mut:delete:${org.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;

    const floorPlan = await getFloorPlan(org.businessId, id);
    if (!floorPlan) return jsonError("No floor plan found", 404);

    await deleteFloorPlan(org.businessId, floorPlan.id);

    await writeAudit({
      userId: org.session.user.id,
      businessId: org.businessId,
      action: "floor_plan.deleted",
      metadata: { entity: "FloorPlan", entityId: floorPlan.id, quotationId: id },
    });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
