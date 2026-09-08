"use client";

import { AlertTriangle } from "lucide-react";

export function ErrorPanel({
  title,
  message,
  requestId,
  onReset,
}: {
  title: string;
  message: string;
  requestId?: string | null;
  onReset?: () => void;
}) {
  return (
    <div className="flex min-h-[40vh] flex-col items-center justify-center gap-4 px-4 text-center">
      <div className="flex size-12 items-center justify-center rounded-xl bg-red-50 text-red-600 dark:bg-red-950 dark:text-red-400">
        <AlertTriangle className="size-6" aria-hidden />
      </div>
      <div className="space-y-1">
        <h1 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">{title}</h1>
        <p className="mx-auto max-w-md text-sm text-slate-600 dark:text-zinc-400">{message}</p>
      </div>
      {onReset ? (
        <button
          type="button"
          onClick={onReset}
          className="flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800 dark:bg-primary-600 dark:hover:bg-primary-700"
        >
          Try again
        </button>
      ) : null}
      {requestId ? (
        <p className="text-xs text-slate-400 dark:text-zinc-500">
          Reference: <span className="font-mono">{requestId}</span>
        </p>
      ) : null}
    </div>
  );
}