"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Package, Trash2, RotateCcw } from "lucide-react";
import { PageHeader, Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { AssetForm } from "@/components/assets/AssetForm";

interface JobHistoryEntry {
  id: string;
  jobId: string;
  assignedAt: string;
  returnedAt: string | null;
  job: { id: string; title: string; status: string; quotation: { quoteNumber: string } };
}

interface Asset {
  id: string;
  name: string;
  description: string | null;
  purchaseDate: string | null;
  purchaseCostPence: number;
  depreciationMethod: string;
  usefulLifeMonths: number;
  status: string;
  currentValuePence: number;
  accumulatedDepreciationPence: number;
  createdAt: string;
  updatedAt: string;
  jobHistory: JobHistoryEntry[];
}

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: "bg-green-100 text-green-700",
  RETIRED: "bg-slate-100 text-slate-600",
  DISPOSED: "bg-red-100 text-red-700",
};

export function AssetDetailPage({ assetId }: { assetId: string }) {
  const confirmAction = useConfirm();
  const [asset, setAsset] = useState<Asset | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [editing, setEditing] = useState(false);

  const load = useCallback(() => {
    let cancelled = false;
    async function loadData() {
      try {
        const data = await clientApi<{ asset: Asset }>(`/api/assets/${assetId}`);
        if (cancelled) return;
        setAsset(data.asset);
        setError(null);
      } catch (e) {
        if (!cancelled) setError(errorMessage(e, "Failed to load asset"));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void loadData();
    return () => { cancelled = true; };
  }, [assetId]);

  useEffect(() => {
    const cancel = load();
    return () => cancel();
  }, [load]);

  async function handleRetire() {
    if (!await confirmAction({ title: "Retire asset?", message: "Retire this asset? It will be marked as retired but kept for history.", variant: "danger", confirmLabel: "Retire" })) return;
    try {
      await clientApi(`/api/assets/${assetId}`, { method: "DELETE" });
      void load();
    } catch (e) {
      setError(errorMessage(e, "Failed to retire asset"));
    }
  }

  async function handleDispose() {
    if (!await confirmAction({ title: "Dispose of asset?", message: "Dispose of this asset? This marks it as disposed and cannot be undone.", variant: "danger", confirmLabel: "Dispose" })) return;
    try {
      await clientApi(`/api/assets/${assetId}/dispose`, { method: "POST" });
      void load();
    } catch (e) {
      setError(errorMessage(e, "Failed to dispose asset"));
    }
  }

  if (loading) {
    return <div className="flex justify-center py-16"><Spinner /></div>;
  }

  if (error && !asset) {
    return (
      <div>
        <PageHeader title="Asset" />
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        <Link href="/assets" className="mt-4 inline-flex items-center gap-2 text-sm text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400">
          <ArrowLeft className="size-4" /> Back to assets
        </Link>
      </div>
    );
  }

  if (!asset) return null;

  if (editing) {
    return (
      <div>
        <Link href={`/assets/${assetId}`} className="mb-3 inline-flex items-center gap-1 text-sm text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400">
          <ArrowLeft className="size-4" /> Cancel editing
        </Link>
        <PageHeader title="Edit asset" icon={<Package className="size-5" />} />
        <div className="mt-4">
          <AssetForm
            mode="edit"
            initialData={asset}
            onSaved={() => { setEditing(false); void load(); }}
          />
        </div>
      </div>
    );
  }

  const depreciationPct = asset.purchaseCostPence > 0
    ? Math.round((asset.accumulatedDepreciationPence / asset.purchaseCostPence) * 100)
    : 0;

  return (
    <div>
      <Link href="/assets" className="mb-3 inline-flex items-center gap-1 text-sm text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400">
        <ArrowLeft className="size-4" /> Back to assets
      </Link>

      <PageHeader
        title={asset.name}
        description={asset.description ?? "No description"}
        icon={<Package className="size-5" />}
        actions={
          <div className="flex items-center gap-2">
            {asset.status === "ACTIVE" && (
              <>
                <Button variant="secondary" onClick={() => setEditing(true)}>Edit</Button>
                <Button variant="secondary" icon={<RotateCcw className="size-4" />} onClick={() => void handleRetire()}>
                  Retire
                </Button>
                <Button variant="danger" icon={<Trash2 className="size-4" />} onClick={() => void handleDispose()}>
                  Dispose
                </Button>
              </>
            )}
          </div>
        }
      />

      {/* Summary cards */}
      <div className="mt-4 grid gap-3 sm:grid-cols-4">
        <Card className="px-4 py-3">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Purchase cost</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{formatPenceAsGBP(asset.purchaseCostPence)}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Current value</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{formatPenceAsGBP(asset.currentValuePence)}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Accumulated depreciation</p>
          <p className="mt-1 text-lg font-semibold text-slate-900">{formatPenceAsGBP(asset.accumulatedDepreciationPence)}</p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Status</p>
          <p className="mt-1">
            <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-medium", STATUS_STYLES[asset.status] ?? "bg-slate-100 text-slate-700")}>
              {asset.status.toLowerCase()}
            </span>
          </p>
        </Card>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      {/* Details */}
      <div className="mt-6">
        <h2 className="text-base font-semibold text-slate-900">Details</h2>
        <Card className="mt-3 divide-y divide-slate-100">
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-sm text-slate-500 dark:text-zinc-400">Purchase date</span>
            <span className="text-sm font-medium text-slate-900">
              {asset.purchaseDate ? formatDate(asset.purchaseDate) : "—"}
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-sm text-slate-500 dark:text-zinc-400">Depreciation method</span>
            <span className="text-sm font-medium text-slate-900">
              {asset.depreciationMethod === "STRAIGHT_LINE" ? "Straight line" : "Reducing balance"}
            </span>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-sm text-slate-500 dark:text-zinc-400">Useful life</span>
            <span className="text-sm font-medium text-slate-900">{asset.usefulLifeMonths} months</span>
          </div>
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-sm text-slate-500 dark:text-zinc-400">Depreciation to date</span>
            <span className="text-sm font-medium text-slate-900">{depreciationPct}%</span>
          </div>
        </Card>
      </div>

      {/* Job history */}
      <div className="mt-6">
        <h2 className="text-base font-semibold text-slate-900">Job history</h2>
        {asset.jobHistory.length === 0 ? (
          <Card className="mt-3 px-4 py-8 text-center text-sm text-slate-500 dark:text-zinc-400">
            This asset has not been assigned to any jobs yet.
          </Card>
        ) : (
          <Card className="mt-3">
            <div className="divide-y divide-slate-100">
              {asset.jobHistory.map((jh) => (
                <Link
                  key={jh.id}
                  href={`/jobs/${jh.jobId}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800 dark:text-zinc-200">{jh.job.title}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
                      {jh.job.quotation.quoteNumber} · Assigned {formatDate(jh.assignedAt)}
                      {jh.returnedAt ? ` · Returned ${formatDate(jh.returnedAt)}` : " · Active"}
                    </p>
                  </div>
                  <span className="shrink-0 rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700">
                    {jh.job.status.replace("_", " ")}
                  </span>
                </Link>
              ))}
            </div>
          </Card>
        )}
      </div>
    </div>
  );
}
