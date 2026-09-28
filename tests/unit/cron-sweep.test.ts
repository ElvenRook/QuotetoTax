import { describe, expect, it, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

// §13 WH-03 — cron sweep is a public writer: secret-gated AND rate-limited
// per caller IP before the secret check, like the email/Stripe webhooks.

const sweepMock = vi.hoisted(() => vi.fn().mockResolvedValue({ swept: 0 }));
vi.mock("@/server/scheduler", () => ({ sweepAllBusinesses: sweepMock }));

const enqueueMock = vi.hoisted(() => vi.fn().mockResolvedValue(false));
vi.mock("@/server/queue", () => ({ enqueueDailySweep: enqueueMock }));

vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({ db: {} }));

vi.mock("@/lib/env", () => ({
  env: { cronSecret: "cron-test-secret", webhookSecret: "wh-secret" },
  storageDir: "./data/attachments",
  isEmailConfigured: () => false,
  assertEnvOk: () => {},
}));

vi.mock("@/lib/log", () => ({ log: vi.fn() }));

import { env } from "@/lib/env";
import { GET } from "@/app/api/cron/sweep/route";

function makeReq(ip?: string): NextRequest {
  const headers: Record<string, string> = {};
  if (ip) headers["x-forwarded-for"] = ip;
  return new Request("http://localhost/api/cron/sweep", { headers }) as unknown as NextRequest;
}

const withSecret = { "x-cron-secret": "cron-test-secret" };
const wrongSecret = { "x-cron-secret": "nope" };

function reqWith(ip: string | undefined, header: Record<string, string>): NextRequest {
  return new Request("http://localhost/api/cron/sweep", { headers: { ...(ip ? { "x-forwarded-for": ip } : {}), ...header } }) as unknown as NextRequest;
}

describe("GET /api/cron/sweep — §13", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sweepMock.mockResolvedValue({ swept: 0 });
    enqueueMock.mockResolvedValue(false);
    (env as { cronSecret?: string }).cronSecret = "cron-test-secret";
  });

  it("503s fail-closed when CRON_SECRET is not configured", async () => {
    (env as { cronSecret?: string }).cronSecret = undefined;

    const res = await GET(makeReq());
    expect(res.status).toBe(503);
    expect(sweepMock).not.toHaveBeenCalled();
  });

  it("401s on a wrong secret without sweeping", async () => {
    const res = await GET(reqWith(undefined, wrongSecret));
    expect(res.status).toBe(401);
    expect(sweepMock).not.toHaveBeenCalled();
  });

  it("sweeps on the correct secret", async () => {
    sweepMock.mockResolvedValue({ swept: 3 });
    const res = await GET(reqWith(undefined, withSecret));
    expect(res.status).toBe(200);
    expect((await res.json()).swept).toBe(3);
    expect(sweepMock).toHaveBeenCalledOnce();
  });

  it("enqueues for the pg-boss worker when the queue is available (Phase 4)", async () => {
    enqueueMock.mockResolvedValue(true);

    const res = await GET(reqWith(undefined, withSecret));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, queued: true });
    expect(enqueueMock).toHaveBeenCalledOnce();
    expect(sweepMock).not.toHaveBeenCalled();
  });

  it("rate-limits per IP before the secret check (WH-03)", async () => {
    const ip = "203.0.113.42";
    // 10 attempts in the window are allowed through to the secret check
    for (let i = 0; i < 10; i++) {
      const res = await GET(reqWith(ip, wrongSecret));
      expect(res.status).toBe(401);
    }
    // 11th is throttled with Retry-After, regardless of secret correctness
    const res = await GET(reqWith(ip, withSecret));
    expect(res.status).toBe(429);
    expect(res.headers.get("Retry-After")).toBeTruthy();
    expect(sweepMock).not.toHaveBeenCalled();
  });

  it("accepts the secret via Authorization: Bearer too", async () => {
    const res = await GET(
      new Request("http://localhost/api/cron/sweep", {
        headers: { authorization: "Bearer cron-test-secret" },
      }) as unknown as NextRequest,
    );
    expect(res.status).toBe(200);
    expect(sweepMock).toHaveBeenCalledOnce();
  });
});
