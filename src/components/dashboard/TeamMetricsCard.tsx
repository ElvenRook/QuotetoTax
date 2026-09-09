"use client";

import { Users } from "lucide-react";
import { Card } from "@/components/ui/display";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { clientApi } from "@/lib/client-api";
import Link from "next/link";

interface TeamMetrics {
  memberCount: number;
  recentActivityCount: number;
}

export function TeamMetricsCard() {
  const { data } = useAsyncData<TeamMetrics>(
    (signal) => clientApi<TeamMetrics>("/api/dashboard/stats?team=1", { signal }),
    [],
  );

  if (!data) return null;

  return (
    <Card className="overflow-hidden">
      <div className="border-b border-slate-100 px-4 py-3 dark:border-zinc-800">
        <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Team</h3>
      </div>
      <div className="grid grid-cols-2 divide-x divide-slate-100 dark:divide-zinc-800">
        <div className="px-4 py-3">
          <div className="flex items-center gap-2">
            <Users className="size-4 text-slate-400 dark:text-zinc-500" aria-hidden />
            <span className="text-xs text-slate-500 dark:text-zinc-400">Members</span>
          </div>
          <p className="mt-1 text-lg font-bold text-slate-900 dark:text-zinc-100">{data.memberCount}</p>
        </div>
        <div className="px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="size-4 text-center text-sm text-slate-400 dark:text-zinc-500" aria-hidden>⚡</span>
            <span className="text-xs text-slate-500 dark:text-zinc-400">Actions (7d)</span>
          </div>
          <p className="mt-1 text-lg font-bold text-slate-900 dark:text-zinc-100">{data.recentActivityCount}</p>
        </div>
      </div>
      <div className="border-t border-slate-100 px-4 py-2 dark:border-zinc-800">
        <Link href="/settings/team" className="text-xs font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400">
          Manage team →
        </Link>
      </div>
    </Card>
  );
}
