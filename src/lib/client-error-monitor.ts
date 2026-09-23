/**
 * Optional Sentry/GlitchTip client-side error reporting.
 *
 * No-op unless NEXT_PUBLIC_SENTRY_DSN is set (inlined by Next at build time);
 * errors always fall back to the console first. The SDK is only loaded lazily
 * when a DSN is configured, so an unconfigured build ships no extra client code.
 *
 * For the error POST to leave the browser, the DSN origin must be allowed by
 * the CSP `connect-src` — next.config.ts adds it automatically when the env var
 * is present. This module never throws.
 */
type SentrySdk = typeof import("@sentry/nextjs");

import { scrubErrorEvent } from "@/lib/error-scrub";

let sdkPromise: Promise<SentrySdk | null> | null = null;

function clientDsn(): string | undefined {
  return process.env.NEXT_PUBLIC_SENTRY_DSN?.trim() || undefined;
}

function getSentry(): Promise<SentrySdk | null> {
  const dsn = clientDsn();
  if (!dsn) return Promise.resolve(null);
  if (!sdkPromise) {
    sdkPromise = import("@sentry/nextjs")
      .then((sdk) => {
        sdk.init({
          dsn,
          environment: process.env.NODE_ENV ?? "development",
          tracesSampleRate: 0,
          sampleRate: 1,
          // Strip ?token=…-style query strings before events leave the browser
          // (audit S-06).
          beforeSend: scrubErrorEvent,
          beforeSendTransaction: scrubErrorEvent,
        });
        return sdk;
      })
      .catch((e: unknown) => {
        console.error("[sentry] client init failed", e);
        sdkPromise = null;
        return null;
      });
  }
  return sdkPromise;
}

export function captureClientError(
  error: unknown,
  context: { url?: string; method?: string; status?: number; requestId?: string } = {},
): void {
  const detail = error instanceof Error ? error.message : String(error);
  console.error(
    "[api]",
    context.method ?? "GET",
    context.url ?? "(unknown)",
    `status=${context.status ?? 0}`,
    `requestId=${context.requestId ?? "none"}`,
    detail,
  );
  void getSentry().then((sdk) => {
    if (!sdk) return;
    sdk.captureException(error, {
      extra: {
        url: context.url ?? null,
        method: context.method ?? null,
        status: context.status ?? null,
        requestId: context.requestId ?? null,
      },
    });
  });
}