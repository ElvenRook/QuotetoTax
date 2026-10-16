"use client";

import Link from "next/link";
import { Shield, AlertTriangle, Clock } from "lucide-react";
import { Card } from "@/components/ui/display";
import { cn } from "@/lib/cn";
import { useAsyncData } from "@/components/ui/useAsyncData";

// ---------------------------------------------------------------------------
// Compliance Summary Card — shows certificate health on the dashboard
// ---------------------------------------------------------------------------

interface CertificateSummary {
  total: number;
  active: number;
  expiring: number;
  expired: number;
  byType: { type: string; count: number }[];
}

export function ComplianceSummaryCard({ className }: { className?: string }) {
  const { data: summary } = useAsyncData<CertificateSummary>(
    (signal) => fetch("/api/certificates/summary", { signal }).then((r) => r.json()).then((d) => d.data),
    [],
  );

  if (!summary || summary.total === 0) return null;

  const healthScore = summary.total > 0
    ? Math.round(((summary.active - summary.expired) / summary.total) * 100)
    : 100;

  const healthColor = healthScore >= 80
    ? "text-emerald-700 dark:text-emerald-400"
    : healthScore >= 50
    ? "text-amber-700 dark:text-amber-400"
    : "text-red-600 dark:text-red-400";

  const healthBg = healthScore >= 80
    ? "bg-emerald-50"
    : healthScore >= 50
    ? "bg-amber-50"
    : "bg-red-50";

  return (
    <Card className={cn("p-4", className)}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className={cn("flex size-10 items-center justify-center rounded-lg", healthBg)}>
            <Shield className={cn("size-5", healthColor)} />
          </div>
          <div>
            <h3 className="text-sm font-medium text-gray-900">Compliance</h3>
            <p className="text-xs text-gray-500 dark:text-zinc-400">{summary.total} certificate{summary.total !== 1 ? "s" : ""}</p>
          </div>
        </div>
        <Link
          href="/certificates"
          className="text-sm font-medium text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400"
        >
          View all
        </Link>
      </div>

      <div className="mt-4 grid grid-cols-3 gap-3">
        <div className="rounded-lg bg-emerald-50 p-3 text-center dark:bg-emerald-950">
          <div className="text-lg font-bold text-emerald-700 dark:text-emerald-400">{summary.active}</div>
          <div className="text-xs text-gray-600 dark:text-zinc-400">Active</div>
        </div>
        <div className="rounded-lg bg-amber-50 p-3 text-center dark:bg-amber-950">
          <div className="text-lg font-bold text-amber-700 dark:text-amber-400">{summary.expiring}</div>
          <div className="text-xs text-gray-600 dark:text-zinc-400">Expiring</div>
        </div>
        <div className="rounded-lg bg-red-50 p-3 text-center dark:bg-red-950">
          <div className="text-lg font-bold text-red-600 dark:text-red-400">{summary.expired}</div>
          <div className="text-xs text-gray-600 dark:text-zinc-400">Expired</div>
        </div>
      </div>

      {summary.expiring > 0 && (
        <div className="mt-3 flex items-center gap-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-700">
          <AlertTriangle className="size-4" />
          <span>{summary.expiring} certificate{summary.expiring !== 1 ? "s" : ""} expiring within 30 days</span>
        </div>
      )}

      {summary.expired > 0 && (
        <div className="mt-2 flex items-center gap-2 rounded-lg bg-red-50 p-2 text-xs text-red-700">
          <Clock className="size-4" />
          <span>{summary.expired} expired certificate{summary.expired !== 1 ? "s" : ""} — renewal required</span>
        </div>
      )}
    </Card>
  );
}
