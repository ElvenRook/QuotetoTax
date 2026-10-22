import "server-only";

import { PgBoss, type ConstructorOptions, type Job } from "pg-boss";
import { log } from "@/lib/log";
import { sweepAllBusinesses } from "@/server/scheduler";
import { runPushJob } from "@/server/xero-batch";
import { runQboPushJob } from "@/server/qbo-batch";

/**
 * pg-boss job queue (perf plan Phase 4).
 *
 * Replaces inline execution of scheduled sweeps: the HTTP cron endpoint
 * enqueues a job and an in-process worker (started from instrumentation.ts)
 * runs it. pg-boss persists jobs, retries with backoff and de-duplicates via
 * singletonKey, so overlapping cron hits can't stack sweeps.
 *
 * Connection: DATABASE_URL_DIRECT (required — pg-boss uses LISTEN/NOTIFY and
 * its own schema, both of which misbehave through the Neon pooler). Falls
 * back to DATABASE_URL with a warning when the direct URL is absent.
 *
 * Schema: pg-boss owns and migrates its `pgboss` schema at start().
 * Worker boot failures are retried every 60s (unref'd timer) and never crash
 * the app. Set QUEUE_WORKER_DISABLED=true to skip worker startup (the queue
 * can still be written to by other instances).
 */

export const DAILY_SWEEP_JOB = "daily-sweep";
export const XERO_PUSH_JOB = "xero-push";
export const QBO_PUSH_JOB = "qbo-push";
/** 08:00 UTC — matches the historical external-cron cadence (UTC-hosted). */
const DAILY_SWEEP_CRON = "0 8 * * *";
const WORKER_RETRY_MS = 60_000;
/** Period batches are bounded, but a large quarter with slow provider calls can run minutes. */
const PUSH_EXPIRE_SECONDS = 3600;

/** Polling intervals (seconds). 600 = 10 min, so the DB idles ≥5 min and can scale to zero. */
export const PG_BOSS_POLLING_INTERVAL_SECONDS = 600;
/** 10 min notify fallback — same intent. */
export const PG_BOSS_NOTIFY_POLLING_INTERVAL_SECONDS = 600;

declare global {
  // Survive Next.js hot-reload module re-evaluation (same pattern as broadcast.ts).
  var __qttQueueBoss: PgBoss | undefined;
  var __qttQueueBossStart: Promise<PgBoss> | undefined;
  var __qttQueueWorkerStarted: boolean | undefined;
  var __qttQueueWorkerRetry: ReturnType<typeof setTimeout> | undefined;
}

function resolveConnectionString(): string | null {
  const direct = process.env.DATABASE_URL_DIRECT;
  if (direct) return direct;
  const url = process.env.DATABASE_URL;
  if (url) {
    log("warn", "queue.pooler_fallback", {
      note: "DATABASE_URL_DIRECT unset — pg-boss prefers the direct URL (LISTEN/NOTIFY + schema migrations)",
    });
    return url;
  }
  return null;
}

/** Lazy, deduplicated queue connection. Rejects when the DB is unreachable. */
async function connectQueue(): Promise<PgBoss> {
  if (globalThis.__qttQueueBoss) return globalThis.__qttQueueBoss;
  if (globalThis.__qttQueueBossStart) return globalThis.__qttQueueBossStart;

  globalThis.__qttQueueBossStart = (async () => {
    const connectionString = resolveConnectionString();
    if (!connectionString) {
      throw new Error("no database URL configured (DATABASE_URL_DIRECT / DATABASE_URL)");
    }
    // Construct PgBoss with long polling intervals so the DB can idle ≥5 min
    // and scale to zero between polls. The pg-boss runtime reads these from the
    // config (attorney.js), but the shipped ConstructorOptions type predates them,
    // so we assert the extended shape explicitly.
    const boss = new PgBoss({
      connectionString,
      application_name: "quotetotax-queue",
      pollingIntervalSeconds: PG_BOSS_POLLING_INTERVAL_SECONDS,
      notifyPollingIntervalSeconds: PG_BOSS_NOTIFY_POLLING_INTERVAL_SECONDS,
    } as ConstructorOptions);
    await boss.start();
    // v12: queues must be declared before send()/work() — idempotent upsert.
    await boss.createQueue(DAILY_SWEEP_JOB);
    await boss.createQueue(XERO_PUSH_JOB);
    await boss.createQueue(QBO_PUSH_JOB);
    globalThis.__qttQueueBoss = boss;
    log("info", "queue.connected", {});
    return boss;
  })().finally(() => {
    globalThis.__qttQueueBossStart = undefined;
  });

  return globalThis.__qttQueueBossStart;
}

/**
 * Start the in-process worker: registers the daily-sweep handler and the
 * 08:00 UTC schedule (upserted on every boot — safe to call repeatedly).
 * Never throws; failures schedule a 60s retry.
 */
export async function startQueueWorker(): Promise<void> {
  if (globalThis.__qttQueueWorkerStarted) return;
  if (process.env.QUEUE_WORKER_DISABLED === "true") return;
  globalThis.__qttQueueWorkerStarted = true;

  try {
    const boss = await connectQueue();

    // Batch handler: jobs arrive as an array; the sweep is idempotent, so one
    // run covers the whole batch (singletonKey keeps batches to one job anyway).
    // Poll at long intervals so the DB can scale to zero between polls.
    await boss.work(DAILY_SWEEP_JOB, {
      pollingIntervalSeconds: PG_BOSS_POLLING_INTERVAL_SECONDS,
      notifyPollingIntervalSeconds: PG_BOSS_NOTIFY_POLLING_INTERVAL_SECONDS,
    }, async (jobs: Job[]) => {
      log("info", "queue.job_started", { job: DAILY_SWEEP_JOB, jobs: jobs.length });
      const result = await sweepAllBusinesses();
      log("info", "queue.job_complete", { job: DAILY_SWEEP_JOB, ...result });
    });

    await boss.schedule(DAILY_SWEEP_JOB, DAILY_SWEEP_CRON, {}, { retryLimit: 3, retryBackoff: true });

    // One handler per PushJob id — runs the batch and records all progress on
    // the DB row, so even a lost/retried job lands in a consistent state.
    const pushWorkOpts = {
      pollingIntervalSeconds: PG_BOSS_POLLING_INTERVAL_SECONDS,
      notifyPollingIntervalSeconds: PG_BOSS_NOTIFY_POLLING_INTERVAL_SECONDS,
    };
    await boss.work(XERO_PUSH_JOB, pushWorkOpts, async (jobs: Job[]) => {
      for (const job of jobs) {
        const pushJobId =
          job.data && typeof job.data === "object" && "jobId" in job.data
            ? (job.data as { jobId?: unknown }).jobId
            : null;
        if (typeof pushJobId !== "string" || !pushJobId) {
          log("warn", "queue.xero_push_malformed", { id: job.id });
          continue;
        }
        log("info", "queue.job_started", { job: XERO_PUSH_JOB, pushJobId });
        await runPushJob(pushJobId); // never throws — failures recorded on the row
      }
    });

    await boss.work(QBO_PUSH_JOB, pushWorkOpts, async (jobs: Job[]) => {
      for (const job of jobs) {
        const pushJobId =
          job.data && typeof job.data === "object" && "jobId" in job.data
            ? (job.data as { jobId?: unknown }).jobId
            : null;
        if (typeof pushJobId !== "string" || !pushJobId) {
          log("warn", "queue.qbo_push_malformed", { id: job.id });
          continue;
        }
        log("info", "queue.job_started", { job: QBO_PUSH_JOB, pushJobId });
        await runQboPushJob(pushJobId); // never throws — failures recorded on the row
      }
    });

    log("info", "queue.worker_started", { cron: DAILY_SWEEP_CRON });
  } catch (err) {
    globalThis.__qttQueueWorkerStarted = false;
    log("error", "queue.worker_start_failed", {
      error: err instanceof Error ? err.message : String(err),
    });
    if (!globalThis.__qttQueueWorkerRetry) {
      globalThis.__qttQueueWorkerRetry = setTimeout(
        () => {
          globalThis.__qttQueueWorkerRetry = undefined;
          void startQueueWorker();
        },
        WORKER_RETRY_MS,
      );
      globalThis.__qttQueueWorkerRetry.unref?.();
    }
  }
}

/**
 * Enqueue the daily sweep. Returns false when the queue is unavailable so
 * callers can fall back to running the sweep inline.
 */
export async function enqueueDailySweep(): Promise<boolean> {
  try {
    const boss = await connectQueue();
    await boss.send(DAILY_SWEEP_JOB, {}, {
      singletonKey: DAILY_SWEEP_JOB, // dedupe overlapping cron hits
      expireInSeconds: 900,
      retryLimit: 3,
      retryDelay: 60,
      retryBackoff: true,
      deleteAfterSeconds: 7 * 24 * 3600,
    });
    return true;
  } catch (err) {
    log("warn", "queue.enqueue_failed", {
      job: DAILY_SWEEP_JOB,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/**
 * Enqueue a period push job. Returns false when the queue is unavailable so
 * the caller can fall back to an in-process fire-and-forget run (the job row
 * is already committed, so progress is visible either way). `singletonKey` =
 * the PushJob id — duplicate deliveries of the same job are deduped, while
 * `runPushJob`'s completed-status guard makes even a redelivery harmless.
 */
export async function enqueueXeroPushJob(pushJobId: string): Promise<boolean> {
  try {
    const boss = await connectQueue();
    await boss.send(XERO_PUSH_JOB, { jobId: pushJobId }, {
      singletonKey: pushJobId,
      expireInSeconds: PUSH_EXPIRE_SECONDS,
      retryLimit: 2,
      retryDelay: 30,
      retryBackoff: true,
      deleteAfterSeconds: 7 * 24 * 3600,
    });
    return true;
  } catch (err) {
    log("warn", "queue.enqueue_failed", {
      job: XERO_PUSH_JOB,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}

/**
 * Enqueue a QuickBooks period push job — same contract as
 * enqueueXeroPushJob (false → caller runs in-process; runQboPushJob's
 * completed-status guard makes redelivery harmless).
 */
export async function enqueueQboPushJob(pushJobId: string): Promise<boolean> {
  try {
    const boss = await connectQueue();
    await boss.send(QBO_PUSH_JOB, { jobId: pushJobId }, {
      singletonKey: pushJobId,
      expireInSeconds: PUSH_EXPIRE_SECONDS,
      retryLimit: 2,
      retryDelay: 30,
      retryBackoff: true,
      deleteAfterSeconds: 7 * 24 * 3600,
    });
    return true;
  } catch (err) {
    log("warn", "queue.enqueue_failed", {
      job: QBO_PUSH_JOB,
      error: err instanceof Error ? err.message : String(err),
    });
    return false;
  }
}
