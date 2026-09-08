"use client";

import { useState } from "react";
import Link from "next/link";
import { Plus, Package } from "lucide-react";
import { PageHeader, Card, EmptyState, Spinner } from "@/components/ui/display";
import { Select } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { clientApi } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";

interface Asset {
  id: string;
  name: string;
  description: string | null;
  purchaseDate: string | null;
  purchaseCostPence: number;
  status: string;
  currentValuePence: number;
  createdAt: string;
}

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: "bg-green-100 text-green-700",
  RETIRED: "bg-slate-100 dark:bg-zinc-800 text-slate-600 dark:text-zinc-400",
  DISPOSED: "bg-red-100 text-red-700",
};

export function AssetRegisterPage() {
  const [filterStatus, setFilterStatus] = useState("");

  const { data, error, loading, refetch } = useAsyncData<{ assets: Asset[] }>(
    (signal) => clientApi<{ assets: Asset[] }>(filterStatus ? `/api/assets?status=${filterStatus}` : "/api/assets", { signal }),
    [filterStatus],
  );
  useRefreshOnFocus(refetch);

  const assets = data?.assets ?? null;

  const totalValue = assets?.reduce((s, a) => s + a.currentValuePence, 0) ?? 0;
  const totalCost = assets?.reduce((s, a) => s + a.purchaseCostPence, 0) ?? 0;
  const activeCount = assets?.filter((a) => a.status === "ACTIVE").length ?? 0;

  if (loading) {
    return (
      <div>
        <PageHeader title="Assets" />
        <div className="flex justify-center py-16"><Spinner /></div>
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        title="Assets"
        description={
          assets && assets.length > 0
            ? `${assets.length} assets · ${activeCount} active · ${formatPenceAsGBP(totalValue)} current value`
            : undefined
        }
        icon={<Package className="size-5" />}
        actions={
          <Link
            href="/assets/new"
            className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800"
          >
            <Plus className="size-4" /> New asset
          </Link>
        }
      />

      {/* Summary cards */}
      {assets && assets.length > 0 && (
        <div className="mt-4 grid gap-3 sm:grid-cols-3">
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500 dark:text-zinc-500">Total assets</p>
            <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-zinc-100">{assets.length}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500 dark:text-zinc-500">Total cost</p>
            <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(totalCost)}</p>
          </Card>
          <Card className="px-4 py-3">
            <p className="text-xs font-medium text-slate-500 dark:text-zinc-500">Current value</p>
            <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(totalValue)}</p>
          </Card>
        </div>
      )}

      {/* Filter */}
      <div className="mt-4 max-w-xs">
        <Field label="Status" htmlFor="filterStatus">
          <Select id="filterStatus" value={filterStatus} onChange={(e) => setFilterStatus(e.target.value)}>
            <option value="">All statuses</option>
            <option value="ACTIVE">Active</option>
            <option value="RETIRED">Retired</option>
            <option value="DISPOSED">Disposed</option>
          </Select>
        </Field>
      </div>

      {error && (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      )}

      <div className="mt-4">
        {assets === null ? (
          <div className="flex justify-center py-12"><Spinner /></div>
        ) : assets.length === 0 ? (
          <EmptyState
            icon={<Package className="size-8" />}
            title="No assets yet"
            description="Add tools, vehicles, or equipment to track their value over time."
            action={
              <Link
                href="/assets/new"
                className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800"
              >
                <Plus className="size-4" /> Add first asset
              </Link>
            }
          />
        ) : (
          <Card>
            <div className="divide-y divide-slate-100 dark:divide-zinc-800">
              {assets.map((asset) => (
                <Link
                  key={asset.id}
                  href={`/assets/${asset.id}`}
                  className="flex items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-zinc-800"
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-800 dark:text-zinc-200">{asset.name}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-500">
                      {asset.purchaseDate ? `Purchased ${formatDate(asset.purchaseDate)}` : "No purchase date"}
                      {asset.description ? ` · ${asset.description}` : ""}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-medium text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(asset.purchaseCostPence)}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-500">now {formatPenceAsGBP(asset.currentValuePence)}</p>
                  </div>
                  <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-xs font-medium", STATUS_STYLES[asset.status] ?? "bg-slate-100 dark:bg-zinc-800 text-slate-700 dark:text-zinc-300")}>
                    {asset.status.toLowerCase()}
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
