"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Briefcase } from "lucide-react";
import { Card } from "@/components/ui/display";
import { clientApi } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";

interface JobSummary {
  totalJobs: number;
  totalRevenuePence: number;
  totalCostsPence: number;
  avgMarginBp: number;
}

export function JobProfitabilityCard({ className }: { className?: string }) {
  const [summary, setSummary] = useState<JobSummary | null>(null);

  const load = useCallback(() => {
    clientApi<{ jobs: Array<{ totalCostsPence: number; invoiceTotalPence: number | null; profitMarginBp: number | null }> }>("/api/jobs")
      .then((data) => {
        const jobs = data.jobs;
        let totalRevenue = 0;
        let totalCosts = 0;
        let marginSum = 0;
        let marginCount = 0;
        for (const j of jobs) {
          totalRevenue += j.invoiceTotalPence ?? 0;
          totalCosts += j.totalCostsPence;
          if (j.profitMarginBp !== null) {
            marginSum += j.profitMarginBp;
            marginCount++;
          }
        }
        setSummary({
          totalJobs: jobs.length,
          totalRevenuePence: totalRevenue,
          totalCostsPence: totalCosts,
          avgMarginBp: marginCount > 0 ? Math.round(marginSum / marginCount) : 0,
        });
      })
      .catch(() => {
        // Non-critical
      });
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  if (!summary || summary.totalJobs === 0) return null;

  return (
    <Card className={className}>
      <Link href="/jobs" className="block px-4 py-3 transition-colors hover:bg-slate-50">
        <div className="flex items-center gap-3">
          <div className="flex size-10 items-center justify-center rounded-xl bg-violet-50 text-violet-600">
            <Briefcase className="size-5" aria-hidden />
          </div>
          <div className="flex-1">
            <p className="text-sm font-medium text-slate-900">Job profitability</p>
            <p className="text-lg font-semibold text-slate-900">
              {summary.totalJobs} jobs · {formatPenceAsGBP(summary.totalRevenuePence)} revenue
            </p>
          </div>
        </div>
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
          Costs: {formatPenceAsGBP(summary.totalCostsPence)} · Avg margin: {(summary.avgMarginBp / 100).toFixed(1)}%
        </p>
      </Link>
    </Card>
  );
}
