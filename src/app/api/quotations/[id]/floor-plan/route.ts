import { NextRequest } from "next/server";
import { requireApiUser } from "@/server/session";
import { rateLimitHeaders } from "@/server/rate-limit";
import { handleApiError, jsonOk, jsonError } from "@/server/api-utils";
import { writeAudit } from "@/server/audit";
import { uploadFloorPlan, getFloorPlan, getFloorPlanImage, deleteFloorPlan } from "@/server/floor-plans";

/** POST /api/quotations/[id]/floor-plan — upload a floor plan image/PDF */
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    // Rate limit: 10 uploads per minute
    const rl = rateLimitHeaders(`floor-plan:${session.user.id}`, { limit: 10, windowMs: 60_000 });
    if (rl) return rl;

    const form = await req.formData();
    const file = form.get("file");
    if (!file || !(file instanceof File)) {
      return jsonError("No file provided", 400);
    }

    const floorPlan = await uploadFloorPlan(session.user.id, id, file);

    await writeAudit({
      userId: session.user.id,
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
    const session = await requireApiUser();
    const { id } = await params;

    const url = new URL(req.url);
    const serveImage = url.searchParams.get("image");

    if (serveImage) {
      // Serve the actual image bytes
      const { buffer, mimeType } = await getFloorPlanImage(session.user.id, serveImage);
      return new Response(new Uint8Array(buffer), {
        headers: {
          "Content-Type": mimeType,
          "Cache-Control": "private, max-age=86400",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const floorPlan = await getFloorPlan(session.user.id, id);
    return jsonOk(floorPlan);
  } catch (e) {
    return handleApiError(e);
  }
}

/** DELETE /api/quotations/[id]/floor-plan — delete the floor plan */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const session = await requireApiUser();
    const { id } = await params;

    const floorPlan = await getFloorPlan(session.user.id, id);
    if (!floorPlan) return jsonError("No floor plan found", 404);

    await deleteFloorPlan(session.user.id, floorPlan.id);

    await writeAudit({
      userId: session.user.id,
      action: "floor_plan.deleted",
      metadata: { entity: "FloorPlan", entityId: floorPlan.id, quotationId: id },
    });

    return jsonOk({ deleted: true });
  } catch (e) {
    return handleApiError(e);
  }
}
