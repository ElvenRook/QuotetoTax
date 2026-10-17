import { NextRequest } from "next/server";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import { recordWorkerAssessment, listWorkerAssessments } from "@/server/workers";
import { workerAssessmentSchema } from "@/lib/validators";
import { getClientIp, handleApiError, jsonOk, jsonError, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";
import { broadcast } from "@/server/broadcast";

// GET /api/workers/[id]/assessments
export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:read");
    const { id } = await params;
    const assessments = await listWorkerAssessments(businessId, id);
    return jsonOk({ assessments });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/workers/[id]/assessments — employment-status checklist
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "worker:update");
    const _rl = rateLimitHeaders(`mut:post:${orgCtx.memberId}`, { limit: 60, windowMs: 60_000 });
    if (_rl) return _rl;
    const { id } = await params;
    const body = await readJson(req);
    const parsed = workerAssessmentSchema.safeParse(body);
    if (!parsed.success) {
      return jsonError("Please check the assessment answers", 400, parsed.error.flatten().fieldErrors);
    }
    const assessment = await recordWorkerAssessment(businessId, id, session.user.id, {
      answers: parsed.data.answers,
      outcome: parsed.data.outcome,
      cestUrl: parsed.data.cestUrl,
    });
    await writeAudit({
      action: "worker.assess",
      userId: session.user.id,
      businessId,
      metadata: { workerId: id, outcome: parsed.data.outcome },
      ip: getClientIp(req),
    });
    broadcast(businessId, { type: "data-changed", domain: "workers", id });
    return jsonOk({ assessment }, 201);
  } catch (e) {
    return handleApiError(e);
  }
}
