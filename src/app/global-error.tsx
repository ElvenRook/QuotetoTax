"use client";

import { AlertTriangle } from "lucide-react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en-GB">
      <body className="bg-slate-50 dark:bg-zinc-950">
        <div className="flex min-h-screen supports-[min-height:100dvh]:min-h-dvh flex-col items-center justify-center gap-4 px-4 text-center">
          <div className="flex size-12 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950 dark:text-red-400">
            <AlertTriangle className="size-6" aria-hidden />
          </div>
          <div className="space-y-1">
            <h1 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">Something went wrong</h1>
            <p className="mx-auto max-w-md text-sm text-slate-600 dark:text-zinc-400">
              An unexpected error occurred. Please reload the page to continue.
            </p>
          </div>
          <button
            type="button"
            onClick={reset}
            className="flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800 dark:bg-primary-600 dark:hover:bg-primary-700"
          >
            Try again
          </button>
          {error.digest ? (
            <p className="text-xs text-slate-400 dark:text-zinc-500">
              Reference: <span className="font-mono">{error.digest}</span>
            </p>
          ) : null}
        </div>
      </body>
    </html>
  );
}