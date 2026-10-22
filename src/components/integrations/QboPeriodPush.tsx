"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { CloudUpload, AlertTriangle, CheckCircle2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { clientApi, ClientApiError, errorMessage } from "@/lib/client-api";
import { cn } from "@/lib/cn";

// ---------------------------------------------------------------------------
// QuickBooks period push (Phase E) — the single manual "send this period to
// QuickBooks" button for a tax quarter or tax year. Nothing pushes
// automatically: this control starts one PushJob batch (provider=quickbooks)
// and polls it every 2s until it lands.
//
// Renders nothing until the integration is ready (flag on + connected), so tax
// pages stay clean while QuickBooks push is off. An in-flight or finished job
// found for the period still renders — a reload never loses progress.
// ---------------------------------------------------------------------------

export type QboPushJobStatus =
  | "pending"
  | "processing"
  | "completed"
  | "completed_with_errors"
  | "failed";

export interface QboPushJobError {
  entity: string;
  localId: string;
  label: string;
  error: string;
}

export interface QboPushJobDto {
  id: string;
  scope: "QUARTER" | "YEAR";
  taxYear: number;
  quarter: number | null;
  status: QboPushJobStatus;
  totalItems: number;
  processedItems: number;
  pushedCount: number;
  failedCount: number;
  skippedCount: number;
  progress: number;
  errors: QboPushJobError[];
  errorMessage: string | null;
}

const ACTIVE_STATUSES: QboPushJobStatus[] = ["pending", "processing"];
const POLL_MS = 2000;

interface QboPeriodPushProps {
  scope: "QUARTER" | "YEAR";
  taxYear: number;
  quarter?: number;
  /** Compact = header action (button + inline status). Block = full progress panel. */
  compact?: boolean;
  className?: string;
}

function isActive(status: QboPushJobStatus | undefined): boolean {
  return status !== undefined && ACTIVE_STATUSES.includes(status);
}

export function QboPeriodPush({ scope, taxYear, quarter, compact, className }: QboPeriodPushProps) {
  const [ready, setReady] = useState<boolean | null>(null);
  const [job, setJob] = useState<QboPushJobDto | null>(null);
  const [starting, setStarting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const schedulePollRef = useRef<((jobId: string) => void) | null>(null);
  const aliveRef = useRef(true);

  const yearLabel = `${taxYear - 1}/${String(taxYear).slice(-2)}`;
  const periodLabel = scope === "QUARTER" && quarter ? `Q${quarter} ${yearLabel}` : `tax year ${yearLabel}`;
  const query = `scope=${scope}&taxYear=${taxYear}${scope === "QUARTER" && quarter ? `&quarter=${quarter}` : ""}&provider=quickbooks`;

  const stopPolling = useCallback(() => {
    if (pollRef.current) {
      clearTimeout(pollRef.current);
      pollRef.current = null;
    }
  }, []);

  const schedulePoll = useCallback(
    (jobId: string) => {
      stopPolling();
      pollRef.current = setTimeout(async () => {
        try {
          const res = await clientApi<{ job: QboPushJobDto | null }>(`/api/push-jobs/${jobId}?provider=quickbooks`);
          if (!aliveRef.current) return;
          if (res.job) {
            setJob(res.job);
            if (isActive(res.job.status)) schedulePollRef.current?.(jobId);
          }
        } catch (e) {
          if (!aliveRef.current) return;
          if (e instanceof ClientApiError && e.status === 404) return; // job vanished — stop
          schedulePollRef.current?.(jobId); // transient — keep polling
        }
      }, POLL_MS);
    },
    [stopPolling],
  );
  // Self-recursion through a ref so the callback always sees the latest copy.
  useEffect(() => {
    schedulePollRef.current = schedulePoll;
  }, [schedulePoll]);

  useEffect(() => {
    aliveRef.current = true;
    let cancelled = false;
    void (async () => {
      const [health, latest] = await Promise.allSettled([
        clientApi<{ qboPush: { pushReady?: boolean } | null }>("/api/settings/integrations"),
        clientApi<{ job: QboPushJobDto | null }>(`/api/push-jobs?${query}`),
      ]);
      if (cancelled) return;
      setReady(health.status === "fulfilled" && Boolean(health.value.qboPush?.pushReady));
      if (latest.status === "fulfilled" && latest.value.job) {
        setJob(latest.value.job);
        if (isActive(latest.value.job.status)) schedulePoll(latest.value.job.id);
      }
    })();
    return () => {
      cancelled = true;
      aliveRef.current = false;
      stopPolling();
    };
  }, [scope, taxYear, quarter, query, schedulePoll, stopPolling]);

  async function handleStart() {
    setStarting(true);
    setError(null);
    try {
      const res = await clientApi<{ jobId: string; job: QboPushJobDto }>("/api/push-jobs", {
        method: "POST",
        body: JSON.stringify({
          scope,
          taxYear,
          quarter: scope === "QUARTER" ? quarter : undefined,
          provider: "quickbooks",
        }),
      });
      setJob(res.job);
      setReady(true);
      schedulePoll(res.jobId);
    } catch (e) {
      const status = e instanceof ClientApiError ? e.status : 0;
      if (status === 409) {
        // Already running (or setup incomplete) — resume tracking the existing job.
        setError(
          e instanceof Error && e.message.includes("already in progress")
            ? "A push for this period is already in progress — tracking it below."
            : errorMessage(e, "Push cannot start yet."),
        );
        try {
          const latest = await clientApi<{ job: QboPushJobDto | null }>(`/api/push-jobs?${query}`);
          if (latest.job) {
            setJob(latest.job);
            if (isActive(latest.job.status)) schedulePoll(latest.job.id);
          }
        } catch {
          // Keep the 409 message even if the resume fetch fails.
        }
      } else if (status === 403) {
        setError("Only the business owner can send data to QuickBooks.");
      } else {
        setError(errorMessage(e, "Could not start the QuickBooks push."));
      }
    } finally {
      setStarting(false);
    }
  }

  // Hidden entirely while the integration is off and there is no job to show.
  if (ready === null && job === null) return null;
  if (ready === false && job === null) return null;

  const active = isActive(job?.status);
  const failedCount = job?.failedCount ?? 0;
  const statusLine = job
    ? active
      ? `Sending… ${job.processedItems}/${job.totalItems} · ${job.pushedCount} pushed${failedCount ? ` · ${failedCount} failed` : ""}`
      : job.status === "completed" || job.status === "completed_with_errors"
        ? `${job.pushedCount} record${job.pushedCount === 1 ? "" : "s"} sent to QuickBooks${failedCount ? ` · ${failedCount} failed` : ""}`
        : job.status === "failed"
          ? `Push failed${job.errorMessage ? ` — ${job.errorMessage}` : ""}`
          : null
    : null;

  return (
    <div
      className={cn(compact ? "flex flex-wrap items-center gap-2" : "flex flex-col gap-3", className)}
      data-testid="qbo-period-push"
    >
      <Button
        type="button"
        size="md"
        variant="primary"
        icon={<CloudUpload className="size-4" aria-hidden />}
        loading={starting || active}
        loadingLabel="Starting…"
        onClick={() => void handleStart()}
        data-testid="qbo-period-push-action"
      >
        {active
          ? `Sending ${periodLabel}…`
          : job && (job.status === "completed" || job.status === "completed_with_errors")
            ? `Send ${periodLabel} again`
            : `Send ${periodLabel} to QuickBooks`}
      </Button>

      {job && (
        <div className={cn("min-w-0", compact ? "max-w-md flex-1" : "w-full")}>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-zinc-700">
            <div
              className={cn(
                "h-1.5 rounded-full transition-all",
                job.status === "failed"
                  ? "bg-red-500"
                  : job.status === "completed_with_errors"
                    ? "bg-amber-500"
                    : "bg-primary-600",
              )}
              style={{ width: `${Math.max(job.progress, active ? 2 : 100)}%` }}
              role="progressbar"
              aria-valuenow={job.progress}
              aria-valuemin={0}
              aria-valuemax={100}
            />
          </div>
          {statusLine && (
            <p
              className={cn(
                "mt-1 text-xs",
                job.status === "failed"
                  ? "text-red-600 dark:text-red-400"
                  : job.status === "completed_with_errors"
                    ? "text-amber-700 dark:text-amber-400"
                    : "text-text-muted",
              )}
              data-testid="qbo-period-push-status"
            >
              {statusLine}
            </p>
          )}
          {!compact && job.errors.length > 0 && (
            <ul className="mt-1 space-y-1">
              {job.errors.slice(0, 5).map((err) => (
                <li
                  key={`${err.entity}-${err.localId}`}
                  className="flex items-start gap-1.5 text-xs text-red-600 dark:text-red-400"
                >
                  <AlertTriangle className="mt-0.5 size-3 shrink-0" aria-hidden />
                  <span className="min-w-0">
                    <span className="font-medium">{err.label}</span>
                    <span className="text-text-muted"> · {err.entity}</span>
                    <span className="block truncate" title={err.error}>
                      {err.error}
                    </span>
                  </span>
                </li>
              ))}
              {job.errors.length > 5 && (
                <li className="text-xs text-text-muted">
                  …and {job.errors.length - 5} more
                </li>
              )}
            </ul>
          )}
          {!compact && job.status === "completed" && job.pushedCount > 0 && (
            <p className="mt-1 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-400">
              <CheckCircle2 className="size-3.5" aria-hidden />
              Ready to file this period in QuickBooks.
            </p>
          )}
        </div>
      )}

      {error && (
        <p
          role="alert"
          className={cn(
            "text-xs text-red-600 dark:text-red-400",
            compact ? "w-full" : "w-full",
          )}
          data-testid="qbo-period-push-error"
        >
          {error}
          {error.includes("Settings") || error.includes("mapping") ? (
            <>
              {" "}
              <Link href="/settings" className="font-medium underline hover:no-underline">
                Open Settings
              </Link>
            </>
          ) : null}
        </p>
      )}
    </div>
  );
}
