import "server-only";

/**
 * Optional Sentry/GlitchTip server-side error reporting.
 *
 * GlitchTip is Sentry-compatible, so a standard Sentry DSN works as-is.
 * Everything here is a no-op unless SENTRY_DSN is set — errors then continue to
 * reach the console via the existing `log()` calls. This module never throws.
 *
 * The SDK is imported statically so the first capture (which can happen before
 * `instrumentation.ts` has finished its async init) is never dropped, but init
 * itself is deferred to the first `ensureSentryInit()` call.
 */
import * as Sentry from "@sentry/nextjs";
import { env } from "@/lib/env";
import { log } from "@/lib/log";
import { scrubErrorEvent } from "@/lib/error-scrub";

let initAttempted = false;

export function ensureSentryInit(): void {
  if (initAttempted) return;
  initAttempted = true;
  const dsn = env.sentryDsn;
  if (!dsn) return;
  try {
    Sentry.init({
      dsn,
      environment: process.env.NODE_ENV ?? "development",
      tracesSampleRate: 0,
      sampleRate: 1,
      // Strip ?token=…-style query strings before events leave the server
      // (audit S-06).
      beforeSend: scrubErrorEvent,
      beforeSendTransaction: scrubErrorEvent,
    });
  } catch (e) {
    log("warn", "sentry.init_failed", { error: e instanceof Error ? e.message : String(e) });
  }
}

/**
 * Report an error to Sentry/GlitchTip when configured. Returns without doing
 * anything otherwise; callers keep their own `log()` line as the fallback.
 * Never throws.
 */
export function captureServerError(
  error: unknown,
  context: { requestId?: string; url?: string; method?: string } = {},
): void {
  ensureSentryInit();
  if (!env.sentryDsn) return;
  try {
    Sentry.captureException(error, {
      extra: {
        requestId: context.requestId ?? null,
        url: context.url ?? null,
        method: context.method ?? null,
      },
    });
  } catch {
    // Reporting must never take the app down.
  }
}