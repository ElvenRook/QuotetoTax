import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { listWorkers, createWorker } from "@/server/workers";
import { workerCreateSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// GET /api/workers?q=
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:read");
    const q = req.nextUrl.searchParams.get("q") ?? undefined;
    const workers = await listWorkers(businessId, { q });
    return jsonOk({ workers });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/workers
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:create");
    const rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (rl) return rl;
    const body = await readJson(req);
    const parsed = workerCreateSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the worker details", 400, parsed.error.flatten().fieldErrors);
    }
    const worker = await createWorker(businessId, parsed.data);
    await writeAudit({
      action: "worker.create",
      userId: session.user.id,
      businessId,
      metadata: { workerId: worker.id, name: worker.name },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "workers", id: worker.id });
    return jsonOk({ worker }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
