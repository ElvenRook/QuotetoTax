import { NextRequest, NextResponse } from "next/server";
import { env } from "@/lib/env";
import { sweepAllBusinesses } from "@/server/scheduler";
import { enqueueDailySweep } from "@/server/queue";
import { secretsEqual } from "@/server/email";
import { rateLimitHeaders, getClientIp } from "@/server/rate-limit";
import { withTimeout } from "@/server/api-utils";
import { ApiError } from "@/server/errors";
import { log } from "@/lib/log";

/**
 * GET /api/cron/sweep — Unauthenticated cron endpoint.
 *
 * An external scheduler (cron-job.org, GitHub Actions, Vercel Cron, or a local
 * cron) hits this URL daily to sweep overdue invoices and send reminder emails
 * across all businesses. Gated by CRON_SECRET (set in env).
 *
 * The sweep is idempotent — safe to call multiple times per day. Since the
 * pg-boss queue landed (perf plan Phase 4) the preferred path enqueues the
 * sweep for the in-process worker; when the queue is unavailable the endpoint
 * falls back to running the sweep inline (legacy behaviour).
 */
export const runtime = "nodejs";
export const dynamic = "force-dynamic";
// F-3: platform hint; the in-code withTimeout below is the real enforcement.
export const maxDuration = 15;

const SWEEP_TIMEOUT_MS = 15_000;

export async function GET(req: NextRequest) {
  const headers = { "Cache-Control": "no-store" };

  // Public writer — throttle per caller IP before the (timing-safe) secret
  // check, matching the email/Stripe webhook routes (WH-03). 10/min is far
  // above any legitimate scheduler cadence.
  const rl = rateLimitHeaders(`cron-sweep:${getClientIp(req) ?? "anon"}`, { limit: 10, windowMs: 60_000 });
  if (rl) return rl;

  // Validate secret
  const secret = env.cronSecret;
  if (!secret) {
    log("warn", "cron.sweep_no_secret", {});
    return NextResponse.json(
      { error: "CRON_SECRET not configured" },
      { status: 503, headers },
    );
  }

  const provided =
    req.headers.get("x-cron-secret") ??
    req.headers.get("authorization")?.replace(/^Bearer\s+/i, "");

  if (!provided || !secretsEqual(provided, secret)) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers },
    );
  }

  try {
    // F-3: both the enqueue and the legacy inline sweep run under a 15s
    // timeout so a hung DB call can't hold the scheduler's connection open.
    const queued = await withTimeout(enqueueDailySweep(), SWEEP_TIMEOUT_MS, "Sweep enqueue timed out");
    if (queued) {
      return NextResponse.json({ ok: true, queued: true }, { headers });
    }
    // Queue unavailable — run the sweep inline (legacy behaviour).
    const result = await withTimeout(sweepAllBusinesses(), SWEEP_TIMEOUT_MS, "Sweep processing timed out");
    return NextResponse.json({ ok: true, queued: false, ...result }, { headers });
  } catch (err) {
    log("error", "cron.sweep_failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    if (err instanceof ApiError && err.status === 504) {
      return NextResponse.json({ error: err.message }, { status: 504, headers });
    }
    return NextResponse.json(
      { error: "Sweep failed" },
      { status: 500, headers },
    );
  }
}
