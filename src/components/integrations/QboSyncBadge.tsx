"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { clientApi, errorMessage } from "@/lib/client-api";
import { cn } from "@/lib/cn";

// ---------------------------------------------------------------------------
// QuickBooks push-sync badge (Phase E).
//
// One pill showing this record's QBO sync state, plus a "Push to QuickBooks" /
// "Retry" button. Renders nothing until the server reports `ready` (the
// qboPushEnabled feature flag is on AND a QuickBooks connection exists), so
// pages stay clean while the integration is off.
//
// Sync failures never throw out of the API (POST returns ERROR state with a
// 200) — only transport/permission failures land in `error` below.
// ---------------------------------------------------------------------------

export type QboSyncStatus = "NOT_CONFIGURED" | "PENDING" | "SYNCED" | "ERROR";

export interface QboSyncState {
  status: QboSyncStatus;
  remoteId: string | null;
  lastError: string | null;
  lastPushedAt: string | null;
  updatedAt: string | null;
}

interface QboSyncResponse {
  state: QboSyncState;
  ready: boolean;
  pushed?: boolean;
}

interface QboSyncBadgeProps {
  entity: "invoice" | "client";
  id: string;
  className?: string;
}

const STATUS_STYLES: Record<QboSyncStatus, string> = {
  NOT_CONFIGURED: "bg-slate-100 text-slate-600 dark:bg-zinc-800 dark:text-zinc-400",
  PENDING: "bg-amber-50 text-amber-700 dark:bg-amber-900/40 dark:text-amber-400",
  SYNCED: "bg-emerald-50 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-400",
  ERROR: "bg-red-50 text-red-700 dark:bg-red-900/40 dark:text-red-400",
};

const STATUS_LABEL: Record<QboSyncStatus, string> = {
  NOT_CONFIGURED: "Not pushed to QuickBooks",
  PENDING: "Syncing to QuickBooks…",
  SYNCED: "Synced to QuickBooks",
  ERROR: "QuickBooks sync failed",
};

export function QboSyncBadge({ entity, id, className }: QboSyncBadgeProps) {
  const url = `/api/${entity}s/${id}/qbo-sync`;
  const { data, loading, setData } = useAsyncData<QboSyncResponse>(
    (signal) => clientApi<QboSyncResponse>(url, { signal }),
    [url],
    { errorFallback: "Failed to load QuickBooks sync status" },
  );
  const [pushing, setPushing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handlePush() {
    setPushing(true);
    setError(null);
    try {
      const res = await clientApi<QboSyncResponse>(url, { method: "POST" });
      setData(res);
    } catch (e) {
      setError(errorMessage(e, "Push to QuickBooks failed."));
    } finally {
      setPushing(false);
    }
  }

  if (loading || !data || !data.ready) return null;

  const state = data.state;
  const status: QboSyncStatus = state.status;
  const showRetry = status === "ERROR" || status === "PENDING";
  const showPush = status === "NOT_CONFIGURED";

  return (
    <div
      className={cn("flex flex-wrap items-center gap-2", className)}
      data-testid="qbo-sync-badge"
    >
      <span
        title={
          status === "ERROR"
            ? (state.lastError ?? "QuickBooks rejected the push.")
            : status === "SYNCED" && state.lastPushedAt
              ? `Pushed ${new Date(state.lastPushedAt).toLocaleString()}`
              : undefined
        }
        className={cn(
          "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-medium",
          STATUS_STYLES[status],
        )}
      >
        {STATUS_LABEL[status]}
      </span>
      {(showPush || showRetry) && (
        <Button
          type="button"
          size="md"
          variant={showRetry ? "secondary" : "primary"}
          loading={pushing}
          loadingLabel="Pushing…"
          onClick={() => void handlePush()}
          data-testid="qbo-sync-action"
        >
          {showRetry ? "Retry" : "Push to QuickBooks"}
        </Button>
      )}
      {error && (
        <p className="w-full text-xs text-red-600 dark:text-red-400" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
