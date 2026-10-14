"use client";

import { FileText, CreditCard, TrendingUp, Brain } from "lucide-react";
import { Card } from "@/components/ui/display";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { clientApi } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import Link from "next/link";

interface UserMetrics {
  quotationsCreated: number;
  quotationsAccepted: number;
  quotationsValueCreatedPence: number;
  quotationsValueAcceptedPence: number;
  invoicesCreated: number;
  invoicesValueCreatedPence: number;
  paymentsRecorded: number;
  paymentsValuePence: number;
  aiGenerations: number;
  recentActivityCount: number;
  recentQuotations: Array<{ id: string; quoteNumber: string; title: string; status: string; grandTotalPence: number; createdAt: string }>;
}

export function UserMetricsCard() {
  const { data, error, loading } = useAsyncData<UserMetrics>(
    (signal) => clientApi<UserMetrics>("/api/dashboard/stats?user=1", { signal }),
    [],
    { errorFallback: "Could not load your metrics" },
  );

  if (error) {
    return (
      <Card className="p-4">
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
      </Card>
    );
  }

  if (loading || !data) {
    return (
      <Card className="p-4">
        <div className="flex justify-center py-4">
          <span className="inline-block size-5 animate-spin rounded-full border-2 border-slate-300 border-t-primary-700" />
        </div>
      </Card>
    );
  }

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-slate-100 px-4 py-3 dark:border-zinc-800">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">My Performance</h3>
      </div>
      <div className="grid grid-cols-2 gap-0 divide-x divide-slate-100 dark:divide-zinc-800">
        <div className="px-3 py-2">
          <div className="flex items-center gap-1.5">
            <FileText className="size-3 text-slate-500 dark:text-zinc-400" aria-hidden />
            <span className="text-xs text-slate-500 dark:text-zinc-400">Quotes</span>
          </div>
          <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-zinc-100">{data.quotationsCreated}</p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">{data.quotationsAccepted} accepted</p>
        </div>
        <div className="px-3 py-2">
          <div className="flex items-center gap-1.5">
            <CreditCard className="size-3 text-slate-500 dark:text-zinc-400" aria-hidden />
            <span className="text-xs text-slate-500 dark:text-zinc-400">Invoices</span>
          </div>
          <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-zinc-100">{data.invoicesCreated}</p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">{formatPenceAsGBP(data.invoicesValueCreatedPence)}</p>
        </div>
        <div className="px-3 py-2">
          <div className="flex items-center gap-1.5">
            <TrendingUp className="size-3 text-slate-500 dark:text-zinc-400" aria-hidden />
            <span className="text-xs text-slate-500 dark:text-zinc-400">Value</span>
          </div>
          <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(data.quotationsValueCreatedPence)}</p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">{data.quotationsAccepted} accepted</p>
        </div>
        <div className="px-3 py-2">
          <div className="flex items-center gap-1.5">
            <Brain className="size-3 text-slate-500 dark:text-zinc-400" aria-hidden />
            <span className="text-xs text-slate-500 dark:text-zinc-400">AI</span>
          </div>
          <p className="mt-0.5 text-lg font-bold text-slate-900 dark:text-zinc-100">{data.aiGenerations}</p>
          <p className="text-xs text-slate-500 dark:text-zinc-400">{data.recentActivityCount} actions (7d)</p>
        </div>
      </div>
      <div className="border-t border-slate-100 px-4 py-2 dark:border-zinc-800">
        <div className="flex items-center justify-between">
          <Link href="/quotations" className="text-xs font-medium text-primary-700 hover:text-primary-800 dark:hover:text-primary-400 dark:text-primary-400">
            View my quotations →
          </Link>
          <Link href="/invoices" className="text-xs font-medium text-primary-700 hover:text-primary-800 dark:hover:text-primary-400 dark:text-primary-400">
            View invoices →
          </Link>
        </div>
      </div>
    </Card>
  );
}
