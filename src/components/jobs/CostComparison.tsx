"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, TrendingDown, TrendingUp, Minus } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { penceToInputString } from "@/lib/money";
import { cn } from "@/lib/cn";

interface CostComparisonCategory {
  category: string;
  estimatedPence: number;
  actualPence: number;
  variancePence: number;
  varianceBp: number;
  status: "under" | "over" | "on_budget" | "no_estimate" | "no_actual";
}

interface CostComparison {
  jobId: string;
  quotationNumber: string;
  totalEstimatedPence: number;
  totalActualPence: number;
  totalVariancePence: number;
  categories: CostComparisonCategory[];
}

const STATUS_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  under: { bg: "bg-green-50 dark:bg-green-900/20", text: "text-green-700 dark:text-green-400 dark:text-green-300", label: "Under budget" },
  over: { bg: "bg-red-50 dark:bg-red-900/20", text: "text-red-700 dark:text-red-300", label: "Over budget" },
  on_budget: { bg: "bg-slate-50 dark:bg-zinc-800", text: "text-slate-600 dark:text-zinc-400", label: "On budget" },
  no_estimate: { bg: "bg-amber-50 dark:bg-amber-900/20", text: "text-amber-700 dark:text-amber-400 dark:text-amber-300", label: "No estimate" },
  no_actual: { bg: "bg-slate-50 dark:bg-zinc-800", text: "text-text-muted", label: "No actuals" },
};

export function CostComparison({ jobId }: { jobId: string }) {
  const [data, setData] = useState<CostComparison | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const result = await clientApi<CostComparison>(`/api/jobs/${jobId}/cost-comparison`);
      setData(result);
      setError(null);
    } catch (e) {
      setError(errorMessage(e, "Failed to load cost comparison"));
    } finally {
      setLoading(false);
    }
  }, [jobId]);

  useEffect(() => { void load(); }, [load]); // eslint-disable-line react-hooks/set-state-in-effect

  if (loading) {
    return (
      <Card className="flex items-center justify-center px-4 py-8">
        <Loader2 className="size-5 animate-spin text-slate-500 dark:text-zinc-400" />
      </Card>
    );
  }

  if (error) {
    return (
      <Card className="px-4 py-6">
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        <Button variant="ghost" size="sm" className="mt-2" onClick={() => void load()}>Retry</Button>
      </Card>
    );
  }

  if (!data || data.categories.length === 0) {
    return (
      <Card className="px-4 py-8 text-center text-sm text-slate-500 dark:text-zinc-400">
        No cost comparison data available. Add cost entries and ensure the linked quotation has confirmed line items.
      </Card>
    );
  }

  const totalVarianceBp = data.totalEstimatedPence > 0
    ? Math.round((data.totalVariancePence / data.totalEstimatedPence) * 10_000)
    : 0;

  return (
    <div className="space-y-4">
      {/* Summary cards */}
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card className="px-4 py-3">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Estimated</p>
          <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-zinc-100">
            {penceToInputString(data.totalEstimatedPence)}
          </p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Actual</p>
          <p className="mt-1 text-lg font-semibold text-slate-900 dark:text-zinc-100">
            {penceToInputString(data.totalActualPence)}
          </p>
        </Card>
        <Card className="px-4 py-3">
          <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Variance</p>
          <div className="mt-1 flex items-center gap-2">
            {data.totalVariancePence > 0 ? (
              <TrendingUp className="size-5 text-red-600 dark:text-red-400" />
            ) : data.totalVariancePence < 0 ? (
              <TrendingDown className="size-5 text-green-700 dark:text-green-400" />
            ) : (
              <Minus className="size-5 text-slate-500 dark:text-zinc-400" />
            )}
            <p className={cn(
              "text-lg font-semibold",
              data.totalVariancePence > 0 ? "text-red-700 dark:text-red-300" :
              data.totalVariancePence < 0 ? "text-green-700 dark:text-green-400 dark:text-green-300" :
              "text-slate-900 dark:text-zinc-100"
            )}>
              {data.totalVariancePence > 0 ? "+" : ""}{penceToInputString(data.totalVariancePence)}
              <span className="ml-1 text-sm font-normal text-slate-500 dark:text-zinc-400">
                ({totalVarianceBp > 0 ? "+" : ""}{(totalVarianceBp / 100).toFixed(1)}%)
              </span>
            </p>
          </div>
        </Card>
      </div>

      {/* Category breakdown */}
      <Card>
        <div className="border-b border-slate-200 px-4 py-2 dark:border-zinc-700">
          <h3 className="text-sm font-medium text-slate-900 dark:text-zinc-100">By Category</h3>
        </div>
        <div className="divide-y divide-slate-100 dark:divide-zinc-800">
          {data.categories.map((cat) => {
            const style = STATUS_STYLES[cat.status];
            return (
              <div key={cat.category} className="flex items-center gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-sm font-medium text-slate-900 dark:text-zinc-100">
                      {cat.category}
                    </span>
                    <span className={cn("inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium", style.bg, style.text)}>
                      {style.label}
                    </span>
                  </div>
                  <div className="mt-1 flex items-center gap-4 text-xs text-slate-500 dark:text-zinc-400">
                    <span>Est: {penceToInputString(cat.estimatedPence)}</span>
                    <span>Actual: {penceToInputString(cat.actualPence)}</span>
                  </div>
                </div>
                <div className="text-right">
                  <p className={cn(
                    "text-sm font-semibold tabular-nums",
                    cat.variancePence > 0 ? "text-red-700 dark:text-red-300" :
                    cat.variancePence < 0 ? "text-green-700 dark:text-green-400 dark:text-green-300" :
                    "text-slate-600 dark:text-zinc-400"
                  )}>
                    {cat.variancePence > 0 ? "+" : ""}{penceToInputString(cat.variancePence)}
                  </p>
                  {cat.estimatedPence > 0 && (
                    <p className="text-[10px] text-text-muted">
                      {cat.varianceBp > 0 ? "+" : ""}{(cat.varianceBp / 100).toFixed(1)}%
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
