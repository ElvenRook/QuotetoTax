import { NextRequest } from "next/server";
import { z } from "zod";
import { requireOrg } from "@/server/org";
import { authorizeOrg } from "@/server/authorize-org";
import {
  assertPushReady,
  createPushJob,
  findActivePushJob,
  findLatestPushJob,
  resolvePushPeriod,
  runPushJob,
  serializePushJob,
  type PushJobPeriodInput,
} from "@/server/xero-batch";
import {
  assertQboPushReady,
  createQboPushJob,
  findActiveQboPushJob,
  findLatestQboPushJob,
  resolveQboPushPeriod,
  runQboPushJob,
  serializeQboPushJob,
  type QboPushJobPeriodInput,
} from "@/server/qbo-batch";
import { enqueueXeroPushJob, enqueueQboPushJob } from "@/server/queue";
import { ApiError } from "@/server/errors";
import { getClientIp, handleApiError, jsonError, jsonOk, readJson } from "@/server/api-utils";
import { rateLimitHeaders } from "@/server/rate-limit";
import { writeAudit } from "@/server/audit";

const periodSchema = z.object({
  scope: z.enum(["QUARTER", "YEAR"]),
  taxYear: z.number().int().min(2000).max(2100),
  quarter: z.number().int().min(1).max(4).optional(),
  /** Target accounting system — defaults to "xero" for backward compat. */
  provider: z.enum(["xero", "quickbooks"]).optional(),
});

type PushProvider = "xero" | "quickbooks";

function parseProvider(raw: string | null): PushProvider | null {
  if (!raw || raw === "xero") return "xero";
  if (raw === "quickbooks" || raw === "qbo") return "quickbooks";
  return null;
}

function parsePeriodQuery(url: URL): { input: PushJobPeriodInput; provider: PushProvider } | null {
  const provider = parseProvider(url.searchParams.get("provider"));
  if (!provider) return null;
  const scope = url.searchParams.get("scope");
  const taxYearRaw = url.searchParams.get("taxYear");
  if (!scope || !taxYearRaw) return null;
  if (scope !== "QUARTER" && scope !== "YEAR") return null;
  const taxYear = Number(taxYearRaw);
  if (!Number.isInteger(taxYear) || taxYear < 2000 || taxYear > 2100) return null;
  const quarterRaw = url.searchParams.get("quarter");
  const quarter = quarterRaw ? Number(quarterRaw) : undefined;
  if (scope === "QUARTER") {
    if (!Number.isInteger(quarter) || (quarter ?? 0) < 1 || (quarter ?? 0) > 4) return null;
  }
  return { input: { scope, taxYear, quarter }, provider };
}

// GET /api/push-jobs?scope=&taxYear=&quarter=&provider= — latest job for a
// period so a reloaded page resumes progress instead of looking idle.
export async function GET(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    authorizeOrg(orgCtx, "tax:read");

    const parsed = parsePeriodQuery(new URL(req.url));
    if (!parsed) return jsonOk({ job: null });

    const { input, provider } = parsed;
    if (provider === "quickbooks") {
      const qboInput = input as QboPushJobPeriodInput;
      const period = await resolveQboPushPeriod(orgCtx.businessId, qboInput);
      const job = await findLatestQboPushJob(orgCtx.businessId, qboInput, period.startDate, period.endDate);
      return jsonOk({ job: job ? serializeQboPushJob(job) : null });
    }
    const period = await resolvePushPeriod(orgCtx.businessId, input);
    const job = await findLatestPushJob(orgCtx.businessId, input, period.startDate, period.endDate);
    return jsonOk({ job: job ? serializePushJob(job) : null });
  } catch (e) {
    return handleApiError(e);
  }
}

// POST /api/push-jobs — create + enqueue a period push batch.
// 409 when push is unconfigured, the account mapping is incomplete, or a job
// for this period is already pending/processing (double-click guard).
export async function POST(req: NextRequest) {
  try {
    const orgCtx = await requireOrg();
    const { session, businessId } = orgCtx;
    authorizeOrg(orgCtx, "tax:create");

    const bucketKey = `push-jobs:${session.user.id}`;
    const rl = rateLimitHeaders(bucketKey, { limit: 10, windowMs: 60_000 });
    if (rl) return rl;

    const raw = periodSchema.parse(await readJson(req));
    if (raw.scope === "QUARTER" && !raw.quarter) throw new ApiError("quarter is required", 400);
    const provider: PushProvider = raw.provider ?? "xero";

    if (provider === "quickbooks") {
      const input = raw as QboPushJobPeriodInput;
      const period = await resolveQboPushPeriod(businessId, input);
      await assertQboPushReady(businessId);

      const active = await findActiveQboPushJob(businessId, input, period.startDate, period.endDate);
      if (active) {
        return jsonError("A push for this period is already in progress", 409);
      }

      const job = await createQboPushJob({ businessId, userId: session.user.id, input, period });

      await writeAudit({
        action: "qbo.push.start",
        userId: session.user.id,
        businessId,
        metadata: {
          jobId: job.id,
          scope: input.scope,
          taxYear: input.taxYear,
          quarter: input.quarter ?? null,
          startDate: period.startDate.toISOString(),
          endDate: period.endDate.toISOString(),
        },
        ip: getClientIp(req),
      });

      // Prefer the queue worker; fall back to an in-process run when pg-boss
      // is unavailable (the job row is already committed, so progress is
      // visible either way).
      const enqueued = await enqueueQboPushJob(job.id);
      if (!enqueued) {
        runQboPushJob(job.id).catch(() => {});
      }

      return jsonOk({ jobId: job.id, job: serializeQboPushJob(job) }, 202);
    }

    const input = raw as PushJobPeriodInput;
    const period = await resolvePushPeriod(businessId, input);
    await assertPushReady(businessId);

    const active = await findActivePushJob(businessId, input, period.startDate, period.endDate);
    if (active) {
      return jsonError("A push for this period is already in progress", 409);
    }

    const job = await createPushJob({ businessId, userId: session.user.id, input, period });

    await writeAudit({
      action: "push.start",
      userId: session.user.id,
      businessId,
      metadata: {
        jobId: job.id,
        scope: input.scope,
        taxYear: input.taxYear,
        quarter: input.quarter ?? null,
        startDate: period.startDate.toISOString(),
        endDate: period.endDate.toISOString(),
      },
      ip: getClientIp(req),
    });

    const enqueued = await enqueueXeroPushJob(job.id);
    if (!enqueued) {
      runPushJob(job.id).catch(() => {});
    }

    return jsonOk({ jobId: job.id, job: serializePushJob(job) }, 202);
  } catch (e) {
    return handleApiError(e);
  }
}
