"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, Plus, TrendingUp, Banknote, ArrowRight, LayoutDashboard } from "lucide-react";
import { Card, EmptyState, Spinner, PageHeader, StatusBadge } from "@/components/ui/display";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { QuoteDto } from "@/server/quotations";

interface DashboardStats {
  counts: {
    DRAFT: number;
    SENT: number;
    ACCEPTED: number;
    REJECTED: number;
    EXPIRED: number;
    ARCHIVED: number;
  };
  totalValuePence: number;
  acceptedValuePence: number;
  recent: QuoteDto[];
}

export function Dashboard() {
  const [stats, setStats] = useState<DashboardStats | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let mounted = true;
    fetch("/api/dashboard/stats")
      .then(async (res) => {
        const body = (await res.json()) as { ok?: boolean; error?: string; data?: DashboardStats };
        if (!res.ok || !body.ok) throw new Error(body?.error ?? "Failed to load dashboard");
        if (mounted) setStats(body.data ?? null);
      })
      .catch((e) => {
        if (mounted) setError(e instanceof Error ? e.message : "Failed to load dashboard");
      });
    return () => {
      mounted = false;
    };
  }, []);

  if (error) {
    return (
      <div>
        <PageHeader title="Dashboard" />
        <p role="alert" className="mt-6 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {error}
        </p>
      </div>
    );
  }

  if (!stats) {
    return (
      <div>
        <PageHeader title="Dashboard" />
        <div className="mt-6 flex justify-center py-16">
          <Spinner />
        </div>
      </div>
    );
  }

  const liveTotal = stats.counts.DRAFT + stats.counts.SENT + stats.counts.ACCEPTED + stats.counts.REJECTED + stats.counts.EXPIRED;

  return (
    <div>
      <PageHeader
        title="Dashboard"
        description="Your quotation activity at a glance."
        icon={<LayoutDashboard className="size-5" aria-hidden />}
        actions={
          <Link href="/quotations/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
            <Plus className="size-4" aria-hidden /> New quotation
          </Link>
        }
      />

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Active quotations" value={liveTotal} icon={<FileText className="size-5" aria-hidden />} tone="indigo" />
        <MetricCard label="Total quoted value" value={stats.totalValuePence} icon={<TrendingUp className="size-5" aria-hidden />} tone="sky" money />
        <MetricCard label="Accepted value" value={stats.acceptedValuePence} icon={<Banknote className="size-5" aria-hidden />} tone="emerald" money />
        <MetricCard label="Accepted count" value={stats.counts.ACCEPTED} icon={<Banknote className="size-5" aria-hidden />} tone="amber" />
      </div>

      <PipelineStrip counts={stats.counts} className="mt-6" />

      <div className="mt-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatusPill label="Drafts" count={stats.counts.DRAFT} color="bg-slate-100 text-slate-700" href="/quotations?status=DRAFT" />
        <StatusPill label="Sent" count={stats.counts.SENT} color="bg-blue-50 text-blue-700" href="/quotations?status=SENT" />
        <StatusPill label="Accepted" count={stats.counts.ACCEPTED} color="bg-green-50 text-green-700" href="/quotations?status=ACCEPTED" />
        <StatusPill label="Rejected" count={stats.counts.REJECTED} color="bg-red-50 text-red-700" href="/quotations?status=REJECTED" />
        <StatusPill label="Expired" count={stats.counts.EXPIRED} color="bg-amber-50 text-amber-700" href="/quotations?status=EXPIRED" />
        <StatusPill label="Archived" count={stats.counts.ARCHIVED} color="bg-slate-100 text-slate-500" href="/quotations?status=ARCHIVED" />
      </div>

      <div className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900">Recent quotations</h2>
          <Link href="/quotations" className="text-sm font-medium text-primary-700 hover:text-primary-800">
            View all
          </Link>
        </div>
        <div className="mt-3">
          {stats.recent.length === 0 ? (
            <EmptyState
              icon={<FileText className="size-8" />}
              title="No quotations yet"
              description="Create your first quotation to start tracking value and status here."
              action={
                <Link href="/quotations/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
                  <Plus className="size-4" aria-hidden /> New quotation
                </Link>
              }
            />
          ) : (
            <Card className="divide-y divide-slate-100">
              {stats.recent.map((q) => (
                <Link key={q.id} href={`/quotations/${q.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-slate-50">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900">{q.title || q.quoteNumber}</p>
                    <p className="text-xs text-slate-500">
                      {q.quoteNumber} · {q.client ? q.client.companyName || q.client.name : "No client"} · {formatDate(q.createdAt)}
                    </p>
                  </div>
                  {q.grandTotalPence !== null ? (
                    <span className="text-sm font-semibold text-slate-900">{formatPenceAsGBP(q.grandTotalPence)}</span>
                  ) : null}
                  <StatusBadge status={q.status} />
                </Link>
              ))}
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  icon,
  tone,
  money,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  tone: "indigo" | "sky" | "emerald" | "amber";
  money?: boolean;
}) {
  const tones = {
    indigo: "from-indigo-500 via-indigo-600 to-violet-700",
    sky: "from-sky-400 via-sky-500 to-blue-600",
    emerald: "from-emerald-400 via-emerald-500 to-teal-600",
    amber: "from-amber-400 via-amber-500 to-orange-600",
  };
  return (
    <Card className={cn("group relative overflow-hidden bg-gradient-to-br p-4 text-white shadow-md transition-shadow hover:shadow-lg", tones[tone])}>
      <div className="pointer-events-none absolute -right-4 -top-6 size-24 rounded-full bg-white/10 blur-xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-8 -left-4 size-20 rounded-full bg-white/10 blur-lg" aria-hidden />
      <div className="relative">
        <div className="flex size-10 items-center justify-center rounded-xl bg-white/20 shadow-sm ring-1 ring-white/30 backdrop-blur-sm">{icon}</div>
        <p className="mt-3 text-sm font-medium text-white/80">{label}</p>
        <p className="mt-0.5 break-words text-2xl font-bold tracking-tight">{money ? formatPenceAsGBP(value) : value}</p>
      </div>
    </Card>
  );
}

function StatusPill({ label, count, color, href }: { label: string; count: number; color: string; href: string }) {
  return (
    <Link
      href={href}
      className={`flex items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-sm font-medium transition-opacity hover:opacity-80 ${color}`}
    >
      <span>{label}</span>
      <span className="font-semibold">{count}</span>
    </Link>
  );
}

function PipelineStrip({ counts, className }: { counts: DashboardStats["counts"]; className?: string }) {
  const stages = [
    { label: "Drafted", count: counts.DRAFT, bar: "bg-slate-400", text: "text-slate-700", dot: "bg-slate-500" },
    { label: "Sent", count: counts.SENT, bar: "bg-blue-500", text: "text-blue-700", dot: "bg-blue-500" },
    { label: "Accepted", count: counts.ACCEPTED, bar: "bg-green-500", text: "text-green-700", dot: "bg-green-500" },
  ];
  const max = Math.max(counts.DRAFT, counts.SENT, counts.ACCEPTED, 1);
  const sentRate = counts.DRAFT ? Math.round((counts.SENT / counts.DRAFT) * 100) : 0;
  const acceptedRate = counts.SENT ? Math.round((counts.ACCEPTED / counts.SENT) * 100) : 0;
  const rates = [100, sentRate, acceptedRate];

  return (
    <Card className={cn("p-4", className)} hoverable>
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-slate-900">Pipeline</p>
        <Link href="/quotations?view=board" className="text-sm font-medium text-primary-700 hover:text-primary-800">
          Open board
        </Link>
      </div>
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
        {stages.map((s, i) => (
          <div key={s.label} className="flex flex-1 items-center gap-3 sm:flex-row">
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sm font-medium text-slate-700">
                  <span className={cn("size-2 rounded-full", s.dot)} aria-hidden />
                  {s.label}
                </span>
                <span className="text-sm font-semibold text-slate-900">{s.count}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100">
                <div
                  className={cn("h-1.5 rounded-full transition-all", s.bar)}
                  style={{ width: `${Math.round((s.count / max) * 100)}%` }}
                />
              </div>
              <p className={cn("mt-1 text-xs font-medium", s.text)}>{rates[i]}% of previous</p>
            </div>
            {i < stages.length - 1 ? (
              <ArrowRight className="hidden size-4 shrink-0 text-slate-300 sm:block" aria-hidden />
            ) : null}
          </div>
        ))}
      </div>
    </Card>
  );
}
