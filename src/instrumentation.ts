/**
 * Next.js instrumentation hook — runs once when the server boots.
 *
 * Initialises Sentry/GlitchTip (a no-op unless SENTRY_DSN is set) so unhandled
 * server errors are captured even outside the `handleApiError` wrapper.
 * Also starts the pg-boss queue worker (perf plan Phase 4) — skipped during
 * `next build` so build workers don't open queue connections.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureSentryInit } = await import("./server/error-reporting");
    ensureSentryInit();

    if (process.env.NEXT_PHASE !== "phase-production-build") {
      const { startQueueWorker } = await import("./server/queue");
      await startQueueWorker(); // never throws — retries internally
    }
  }
}