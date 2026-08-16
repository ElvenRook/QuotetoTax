/**
 * Next.js instrumentation hook — runs once when the server boots.
 *
 * Initialises Sentry/GlitchTip (a no-op unless SENTRY_DSN is set) so unhandled
 * server errors are captured even outside the `handleApiError` wrapper.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { ensureSentryInit } = await import("./server/error-reporting");
    ensureSentryInit();
  }
}