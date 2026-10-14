"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ClipboardList } from "lucide-react";
import { Card } from "@/components/ui/display";
import { cn } from "@/lib/cn";
import { formatPenceAsGBP } from "@/lib/money";
import { clientApi, errorMessage } from "@/lib/client-api";

/**
 * Dashboard card: shows current tax year net profit and estimated tax.
 * Links to the full Self Assessment page.
 */
export function TaxYearSummaryCard({ className }: { className?: string }) {
  const [data, setData] = useState<{
    taxYearLabel: string;
    netProfitPence: number;
    balanceDuePence: number;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    // Get the current tax year
    const now = new Date();
    const month = now.getMonth();
    const day = now.getDate();
    const year = now.getFullYear();
    const isBeforeApril6 = month < 3 || (month === 3 && day < 6);
    const taxYear = isBeforeApril6 ? year : year + 1;

    void clientApi<{
      taxYearLabel: string;
      netProfitPence: number;
      estimatedTax: { balanceDuePence: number };
    }>(`/api/self-assessment/${taxYear}?method=cash`)
      .then((d) =>
        setData({
          taxYearLabel: d.taxYearLabel,
          netProfitPence: d.netProfitPence,
          balanceDuePence: d.estimatedTax.balanceDuePence,
        }),
      )
      .catch((e) => setError(errorMessage(e, "Failed to load")));
  }, []);

  if (error || !data) return null;

  return (
    <Card className={cn("p-4 sm:p-5", className)}>
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ClipboardList className="size-4 text-primary-600" aria-hidden />
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Self Assessment</h2>
        </div>
        <span className="text-xs text-slate-500 dark:text-zinc-400">{data.taxYearLabel}</span>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3">
        <div>
          <p className="text-xs text-slate-500 dark:text-zinc-400">Net Profit</p>
          <p className="text-lg font-semibold tabular-nums text-slate-900">{formatPenceAsGBP(data.netProfitPence)}</p>
        </div>
        <div>
          <p className="text-xs text-slate-500 dark:text-zinc-400">Est. Balance Due</p>
          <p className={cn("text-lg font-semibold tabular-nums", data.balanceDuePence > 0 ? "text-primary-700 dark:text-primary-400" : "text-green-700 dark:text-green-400")}>{formatPenceAsGBP(data.balanceDuePence)}</p>
        </div>
      </div>
      <Link
        href="/self-assessment"
        className="mt-3 inline-flex h-11 items-center gap-2 rounded-lg bg-primary-50 px-3 text-sm font-medium text-primary-700 dark:text-primary-300 transition-colors hover:bg-primary-100"
      >
        View summary
      </Link>
    </Card>
  );
}
