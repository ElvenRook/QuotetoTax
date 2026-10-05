/**
 * Phase C.1 rework — period push API (src/app/api/push-jobs/**).
 *
 * Coverage (all collaborators mocked, no DB / queue / network):
 *   1. POST — permission (tax:create), rate limit, zod validation, quarter
 *      requirement, readiness 409s, double-trigger 409, audit, enqueue with
 *      in-process runPushJob fallback, 202 acceptance.
 *   2. GET (collection) — permission (tax:read), query parsing, latest-job resume.
 *   3. GET [id] — permission (tax:read), poll rate limit, tenant scoping 404.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  requireOrg: vi.fn(),
  authorizeOrg: vi.fn(),
  assertPushReady: vi.fn(),
  createPushJob: vi.fn(),
  findActivePushJob: vi.fn(),
  findLatestPushJob: vi.fn(),
  resolvePushPeriod: vi.fn(),
  runPushJob: vi.fn(),
  serializePushJob: vi.fn(),
  enqueueXeroPushJob: vi.fn(),
  writeAudit: vi.fn(),
  rateLimitHeaders: vi.fn(),
  pushJobFindFirst: vi.fn(),
}));

vi.mock("@/server/org", () => ({ requireOrg: mocks.requireOrg }));
vi.mock("@/server/authorize-org", () => ({ authorizeOrg: mocks.authorizeOrg }));
vi.mock("@/server/xero-batch", () => ({
  assertPushReady: mocks.assertPushReady,
  createPushJob: mocks.createPushJob,
  findActivePushJob: mocks.findActivePushJob,
  findLatestPushJob: mocks.findLatestPushJob,
  resolvePushPeriod: mocks.resolvePushPeriod,
  runPushJob: mocks.runPushJob,
  serializePushJob: mocks.serializePushJob,
}));
vi.mock("@/server/queue", () => ({ enqueueXeroPushJob: mocks.enqueueXeroPushJob }));
vi.mock("@/server/audit", () => ({ writeAudit: mocks.writeAudit }));
vi.mock("@/server/rate-limit", () => ({ rateLimitHeaders: mocks.rateLimitHeaders }));
vi.mock("@/server/db", () => ({ db: { pushJob: { findFirst: mocks.pushJobFindFirst } } }));
vi.mock("@/server/api-utils", async () => {
  const { NextResponse } = await import("next/server");
  return {
    getClientIp: () => "127.0.0.1",
    jsonOk: (data: unknown, status = 200) => NextResponse.json({ ok: true, data }, { status }),
    jsonError: (message: string, status: number) => NextResponse.json({ ok: false, error: message }, { status }),
    readJson: async (req: { text(): Promise<string> }) => {
      const raw = await req.text();
      if (!raw.trim()) return {};
      return JSON.parse(raw);
    },
    handleApiError: async (e: unknown) => {
      const err = e as { status?: number; name?: string; message?: string };
      const status = err?.status ?? (err?.name === "ZodError" ? 400 : e instanceof SyntaxError ? 400 : 500);
      const message =
        err?.name === "ZodError"
          ? "Invalid input"
          : e instanceof SyntaxError
            ? "Invalid JSON body"
            : (err?.message ?? "request failed");
      return NextResponse.json({ ok: false, error: message }, { status });
    },
  };
});

import { ApiError } from "@/server/errors";
import { GET as getCollection, POST as postJob } from "@/app/api/push-jobs/route";
import { GET as getJob } from "@/app/api/push-jobs/[id]/route";

const BIZ = "biz-1";
const PERIOD = { startDate: new Date(2025, 3, 6), endDate: new Date(2026, 3, 5) };
const JOB_ROW = {
  id: "job-1",
  status: "pending",
  scope: "YEAR",
  taxYear: 2026,
  quarter: null,
  startDate: PERIOD.startDate,
  endDate: PERIOD.endDate,
  totalItems: 0,
  processedItems: 0,
  pushedCount: 0,
  failedCount: 0,
  skippedCount: 0,
  errorsJson: null,
  errorMessage: null,
  createdAt: new Date(2026, 9, 4),
  startedAt: null,
  finishedAt: null,
};

function orgCtx() {
  return { session: { user: { id: "user-1" } }, businessId: BIZ, role: "owner" };
}

function postReq(body: unknown) {
  return new NextRequest("http://localhost/api/push-jobs", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

function getReq(query = "") {
  return new NextRequest(`http://localhost/api/push-jobs${query}`);
}

function pollReq(id: string) {
  return new NextRequest(`http://localhost/api/push-jobs/${id}`);
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.requireOrg.mockResolvedValue(orgCtx());
  mocks.authorizeOrg.mockImplementation(() => {});
  mocks.rateLimitHeaders.mockReturnValue(null);
  mocks.resolvePushPeriod.mockResolvedValue(PERIOD);
  mocks.assertPushReady.mockResolvedValue(undefined);
  mocks.findActivePushJob.mockResolvedValue(null);
  mocks.findLatestPushJob.mockResolvedValue(null);
  mocks.createPushJob.mockResolvedValue(JOB_ROW);
  mocks.serializePushJob.mockImplementation((job: { id: string; status: string }) => ({
    id: job.id,
    status: job.status,
  }));
  mocks.enqueueXeroPushJob.mockResolvedValue(true);
  mocks.runPushJob.mockResolvedValue(undefined);
  mocks.writeAudit.mockResolvedValue(undefined);
  mocks.pushJobFindFirst.mockResolvedValue(null);
});

// ---------------------------------------------------------------------------
// POST /api/push-jobs
// ---------------------------------------------------------------------------

describe("POST /api/push-jobs", () => {
  it("creates, audits and enqueues a YEAR push, answering 202", async () => {
    const res = await postJob(postReq({ scope: "YEAR", taxYear: 2026 }));

    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body).toEqual({ ok: true, data: { jobId: "job-1", job: { id: "job-1", status: "pending" } } });

    expect(mocks.authorizeOrg).toHaveBeenCalledWith(orgCtx(), "tax:create");
    expect(mocks.resolvePushPeriod).toHaveBeenCalledWith(BIZ, { scope: "YEAR", taxYear: 2026 });
    expect(mocks.assertPushReady).toHaveBeenCalledWith(BIZ);
    expect(mocks.createPushJob).toHaveBeenCalledWith({
      businessId: BIZ,
      userId: "user-1",
      input: { scope: "YEAR", taxYear: 2026 },
      period: PERIOD,
    });
    expect(mocks.writeAudit).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "push.start",
        userId: "user-1",
        businessId: BIZ,
        metadata: expect.objectContaining({ jobId: "job-1", scope: "YEAR", taxYear: 2026 }),
      }),
    );
    expect(mocks.enqueueXeroPushJob).toHaveBeenCalledWith("job-1");
    expect(mocks.runPushJob).not.toHaveBeenCalled();
  });

  it("falls back to an in-process run when the queue is unavailable", async () => {
    mocks.enqueueXeroPushJob.mockResolvedValue(false);

    const res = await postJob(postReq({ scope: "YEAR", taxYear: 2026 }));

    expect(res.status).toBe(202);
    expect(mocks.runPushJob).toHaveBeenCalledWith("job-1");
  });

  it("409s before creating anything when push is unready", async () => {
    mocks.assertPushReady.mockRejectedValue(
      new ApiError("Xero push is not ready — enable it and connect Xero in Settings → Integrations", 409),
    );

    const res = await postJob(postReq({ scope: "YEAR", taxYear: 2026 }));

    expect(res.status).toBe(409);
    expect(await res.json()).toMatchObject({ ok: false, error: expect.stringContaining("not ready") });
    expect(mocks.findActivePushJob).not.toHaveBeenCalled();
    expect(mocks.createPushJob).not.toHaveBeenCalled();
    expect(mocks.writeAudit).not.toHaveBeenCalled();
  });

  it("409s with the double-trigger guard when a job is already active", async () => {
    mocks.findActivePushJob.mockResolvedValue({ id: "job-live", status: "processing" });

    const res = await postJob(postReq({ scope: "YEAR", taxYear: 2026 }));

    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({
      ok: false,
      error: "A push for this period is already in progress",
    });
    expect(mocks.createPushJob).not.toHaveBeenCalled();
    expect(mocks.enqueueXeroPushJob).not.toHaveBeenCalled();
  });

  it("400s when a QUARTER push omits the quarter number", async () => {
    const res = await postJob(postReq({ scope: "QUARTER", taxYear: 2026 }));

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "quarter is required" });
    expect(mocks.createPushJob).not.toHaveBeenCalled();
  });

  it("400s on a schema-invalid body", async () => {
    const res = await postJob(postReq({ scope: "WEEK", taxYear: 12 }));

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "Invalid input" });
    expect(mocks.resolvePushPeriod).not.toHaveBeenCalled();
  });

  it("400s on malformed JSON", async () => {
    const res = await postJob(postReq("{not json"));

    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ error: "Invalid JSON body" });
  });

  it("short-circuits with the rate limiter before any work", async () => {
    mocks.rateLimitHeaders.mockReturnValue(
      Response.json({ ok: false, error: "Too many requests" }, { status: 429 }) as never,
    );

    const res = await postJob(postReq({ scope: "YEAR", taxYear: 2026 }));

    expect(res.status).toBe(429);
    expect(mocks.resolvePushPeriod).not.toHaveBeenCalled();
    expect(mocks.createPushJob).not.toHaveBeenCalled();
  });

  it("maps a permission denial onto 403", async () => {
    mocks.authorizeOrg.mockImplementation(() => {
      throw new ApiError("Forbidden", 403);
    });

    const res = await postJob(postReq({ scope: "YEAR", taxYear: 2026 }));

    expect(res.status).toBe(403);
    expect(mocks.createPushJob).not.toHaveBeenCalled();
  });
});

// ---------------------------------------------------------------------------
// GET /api/push-jobs — resume the latest job for a period
// ---------------------------------------------------------------------------

describe("GET /api/push-jobs", () => {
  it("asks for tax:read and answers { job: null } when the query is unusable", async () => {
    const res = await getCollection(getReq("?scope=YEAR"));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, data: { job: null } });
    expect(mocks.authorizeOrg).toHaveBeenCalledWith(orgCtx(), "tax:read");
    expect(mocks.resolvePushPeriod).not.toHaveBeenCalled();
  });

  it("rejects an out-of-range quarter and a bogus scope", async () => {
    const badQuarter = await getCollection(getReq("?scope=QUARTER&taxYear=2026&quarter=9"));
    expect((await badQuarter.json()).data).toEqual({ job: null });

    const badScope = await getCollection(getReq("?scope=MONTH&taxYear=2026"));
    expect((await badScope.json()).data).toEqual({ job: null });

    const badYear = await getCollection(getReq("?scope=YEAR&taxYear=1800"));
    expect((await badYear.json()).data).toEqual({ job: null });
    expect(mocks.resolvePushPeriod).not.toHaveBeenCalled();
  });

  it("returns the serialized latest job for the resolved period", async () => {
    mocks.findLatestPushJob.mockResolvedValue(JOB_ROW);

    const res = await getCollection(getReq("?scope=QUARTER&taxYear=2026&quarter=2"));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, data: { job: { id: "job-1", status: "pending" } } });
    expect(mocks.resolvePushPeriod).toHaveBeenCalledWith(BIZ, {
      scope: "QUARTER",
      taxYear: 2026,
      quarter: 2,
    });
    expect(mocks.findLatestPushJob).toHaveBeenCalledWith(
      BIZ,
      { scope: "QUARTER", taxYear: 2026, quarter: 2 },
      PERIOD.startDate,
      PERIOD.endDate,
    );
    expect(mocks.serializePushJob).toHaveBeenCalledWith(JOB_ROW);
  });

  it("returns job: null when the period has never been pushed", async () => {
    const res = await getCollection(getReq("?scope=YEAR&taxYear=2026"));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, data: { job: null } });
  });
});

// ---------------------------------------------------------------------------
// GET /api/push-jobs/[id] — 2s progress polling
// ---------------------------------------------------------------------------

describe("GET /api/push-jobs/[id]", () => {
  it("returns the job for the caller's business only (tenant-scoped query)", async () => {
    mocks.pushJobFindFirst.mockResolvedValue(JOB_ROW);

    const res = await getJob(pollReq("job-9"), { params: Promise.resolve({ id: "job-9" }) });

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, data: { job: { id: "job-1", status: "pending" } } });
    expect(mocks.authorizeOrg).toHaveBeenCalledWith(orgCtx(), "tax:read");
    expect(mocks.pushJobFindFirst).toHaveBeenCalledWith({
      where: { id: "job-9", businessId: BIZ, provider: "xero" },
    });
    expect(mocks.serializePushJob).toHaveBeenCalledWith(JOB_ROW);
  });

  it("404s for an unknown or another business's job id (no leak)", async () => {
    const res = await getJob(pollReq("job-other"), { params: Promise.resolve({ id: "job-other" }) });

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ ok: true, data: { job: null } });
  });

  it("applies the poll rate limit before touching the database", async () => {
    mocks.rateLimitHeaders.mockReturnValue(
      Response.json({ ok: false, error: "Too many requests" }, { status: 429 }) as never,
    );

    const res = await getJob(pollReq("job-9"), { params: Promise.resolve({ id: "job-9" }) });

    expect(res.status).toBe(429);
    expect(mocks.pushJobFindFirst).not.toHaveBeenCalled();
  });
});
