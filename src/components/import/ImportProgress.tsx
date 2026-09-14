"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import {
  CheckCircle2,
  AlertTriangle,
  Download,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Card, Spinner } from "@/components/ui/display";
import { clientApi, errorMessage } from "@/lib/client-api";
import type { RowError } from "@/lib/import-engine/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface JobStatus {
  id: string;
  type: string;
  status: "pending" | "processing" | "completed" | "failed";
  totalRows: number;
  processedRows: number;
  importedCount: number;
  skippedExistingCount: number;
  skippedInFileCount: number;
  errorCount: number;
  errors: RowError[];
  errorMessage: string | null;
  progress: number;
  createdAt: string;
  updatedAt: string;
}

interface ImportProgressProps {
  jobId: string;
  /** Called when the job reaches a terminal state (completed or failed). */
  onComplete: (result: ImportCompleteResult) => void;
  /** Called when the user wants to download errors as CSV. */
  onDownloadErrors?: (errors: RowError[]) => void;
}

export interface ImportCompleteResult {
  status: "completed" | "failed";
  importedCount: number;
  skippedExistingCount: number;
  skippedInFileCount: number;
  errorCount: number;
  errors: RowError[];
  errorMessage: string | null;
}

// ---------------------------------------------------------------------------
// Polling interval (ms)
// ---------------------------------------------------------------------------

const POLL_INTERVAL_MS = 2_000;

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export function ImportProgress({
  jobId,
  onComplete,
  onDownloadErrors,
}: ImportProgressProps) {
  const [job, setJob] = useState<JobStatus | null>(null);
  const [pollError, setPollError] = useState<string | null>(null);
  const completedRef = useRef(false);

  // Stable reference for onComplete to avoid re-render loops
  const onCompleteRef = useRef(onComplete);
  useEffect(() => {
    onCompleteRef.current = onComplete;
  }, [onComplete]);

  const poll = useCallback(async () => {
    try {
      const data = await clientApi<JobStatus>(`/api/import/status/${jobId}`);
      setJob(data);
      setPollError(null);

      // Terminal state — stop polling and notify parent
      if (data.status === "completed" || data.status === "failed") {
        if (!completedRef.current) {
          completedRef.current = true;
          onCompleteRef.current({
            status: data.status,
            importedCount: data.importedCount,
            skippedExistingCount: data.skippedExistingCount,
            skippedInFileCount: data.skippedInFileCount,
            errorCount: data.errorCount,
            errors: data.errors,
            errorMessage: data.errorMessage,
          });
        }
        return true; // stop
      }
      return false; // continue
    } catch (e) {
      setPollError(errorMessage(e, "Failed to check import status"));
      return false;
    }
  }, [jobId]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let stopped = false;

    async function tick() {
      if (stopped) return;
      const shouldStop = await poll();
      if (!shouldStop && !stopped) {
        timer = setTimeout(tick, POLL_INTERVAL_MS);
      }
    }

    // First poll immediately
    tick();

    return () => {
      stopped = true;
      clearTimeout(timer);
    };
  }, [poll]);

  // --- Render states ---

  if (!job && pollError) {
    return (
      <Card className="border-red-200 bg-red-50 p-6 dark:border-red-800 dark:bg-red-950/30">
        <div className="flex items-start gap-3">
          <AlertTriangle className="size-5 shrink-0 text-red-600 dark:text-red-400" />
          <div>
            <p className="text-sm font-medium text-red-800 dark:text-red-300">
              Lost connection to import progress
            </p>
            <p className="mt-1 text-xs text-red-600 dark:text-red-400">{pollError}</p>
          </div>
        </div>
      </Card>
    );
  }

  if (!job) {
    return (
      <Card className="flex flex-col items-center justify-center p-12">
        <Spinner />
        <p className="mt-4 text-sm text-slate-500 dark:text-zinc-400">
          Starting import...
        </p>
      </Card>
    );
  }

  const isActive = job.status === "pending" || job.status === "processing";
  const isFailed = job.status === "failed";
  const isComplete = job.status === "completed";
  const hasErrors = job.errorCount > 0;

  return (
    <Card className="space-y-5 p-6">
      {/* Header */}
      <div className="flex items-center gap-3">
        {isActive && <Loader2 className="size-6 animate-spin text-primary-600 dark:text-primary-400" />}
        {isComplete && <CheckCircle2 className="size-6 text-green-600 dark:text-green-400" />}
        {isFailed && <AlertTriangle className="size-6 text-red-600 dark:text-red-400" />}
        <div>
          <h3 className="text-base font-semibold text-slate-900 dark:text-zinc-100">
            {isActive
              ? "Importing your data..."
              : isComplete
                ? "Import complete"
                : "Import failed"}
          </h3>
          <p className="text-xs text-slate-500 dark:text-zinc-400">
            {job.processedRows.toLocaleString()} of {job.totalRows.toLocaleString()} rows processed
          </p>
        </div>
      </div>

      {/* Progress bar */}
      <div className="relative h-3 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-zinc-800">
        <div
          className={`h-full rounded-full transition-all duration-500 ease-out ${
            isFailed
              ? "bg-red-500"
              : isComplete
                ? "bg-green-500"
                : "bg-primary-600 dark:bg-primary-500"
          }`}
          style={{ width: `${Math.min(job.progress, 100)}%` }}
          role="progressbar"
          aria-valuenow={job.progress}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label={`Import progress: ${job.progress}%`}
        />
      </div>

      {/* Stats grid */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatBlock
          label="Imported"
          value={job.importedCount}
          color="text-green-700 dark:text-green-400"
        />
        <StatBlock
          label="Skipped (duplicates)"
          value={job.skippedExistingCount + job.skippedInFileCount}
          color="text-amber-700 dark:text-amber-400"
        />
        <StatBlock
          label="Errors"
          value={job.errorCount}
          color={hasErrors ? "text-red-700 dark:text-red-400" : "text-slate-500 dark:text-zinc-400"}
        />
        <StatBlock
          label="Progress"
          value={`${job.progress}%`}
          color="text-slate-700 dark:text-zinc-300"
        />
      </div>

      {/* Error details */}
      {hasErrors && job.errors.length > 0 && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 dark:border-amber-800 dark:bg-amber-950/30">
          <p className="text-sm font-medium text-amber-800 dark:text-amber-300">
            {job.errorCount} row{job.errorCount !== 1 ? "s" : ""} had errors and were skipped
          </p>
          <ul className="mt-2 max-h-32 space-y-1 overflow-y-auto text-xs text-amber-700 dark:text-amber-400">
            {job.errors.slice(0, 10).map((err, i) => (
              <li key={i}>
                Row {err.row}, {err.column}: {err.message}
              </li>
            ))}
            {job.errors.length > 10 && (
              <li>...and {job.errors.length - 10} more</li>
            )}
          </ul>
        </div>
      )}

      {/* Failure message */}
      {isFailed && job.errorMessage && (
        <div className="rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-950/30">
          <p className="text-sm text-red-700 dark:text-red-300">{job.errorMessage}</p>
        </div>
      )}

      {/* Actions */}
      {(isComplete || isFailed) && (
        <div className="flex flex-wrap gap-3">
          {hasErrors && onDownloadErrors && (
            <Button
              variant="secondary"
              size="md"
              onClick={() => onDownloadErrors(job.errors)}
            >
              <Download className="size-4 mr-2" aria-hidden />
              Download error rows
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}

// ---------------------------------------------------------------------------
// Stat block sub-component
// ---------------------------------------------------------------------------

function StatBlock({
  label,
  value,
  color,
}: {
  label: string;
  value: number | string;
  color: string;
}) {
  return (
    <div className="rounded-lg bg-slate-50 p-3 dark:bg-zinc-800/50">
      <p className="text-[10px] font-medium uppercase tracking-wider text-slate-400 dark:text-zinc-500">
        {label}
      </p>
      <p className={`mt-1 text-lg font-semibold ${color}`}>
        {typeof value === "number" ? value.toLocaleString() : value}
      </p>
    </div>
  );
}
