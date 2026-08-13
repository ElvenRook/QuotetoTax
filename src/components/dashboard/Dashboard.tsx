"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FileText, Plus, TrendingUp, Banknote } from "lucide-react";
import { Card, EmptyState, Spinner, PageHeader, StatusBadge } from "@/components/ui/display";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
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
        actions={
          <Link href="/quotations/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
            <Plus className="size-4" aria-hidden /> New quotation
          </Link>
        }
      />

      <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <MetricCard label="Active quotations" value={liveTotal} icon={<FileText className="size-5" aria-hidden />} tone="slate" />
        <MetricCard label="Total quoted value" value={stats.totalValuePence} icon={<TrendingUp className="size-5" aria-hidden />} tone="blue" money />
        <MetricCard label="Accepted value" value={stats.acceptedValuePence} icon={<Banknote className="size-5" aria-hidden />} tone="green" money />
        <MetricCard label="Accepted count" value={stats.counts.ACCEPTED} icon={<Banknote className="size-5" aria-hidden />} tone="green" />
      </div>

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
  tone: "slate" | "blue" | "green";
  money?: boolean;
}) {
  const tones = {
    slate: "bg-slate-100 text-slate-700",
    blue: "bg-blue-50 text-blue-700",
    green: "bg-green-50 text-green-700",
  };
  return (
    <Card className="p-4">
      <div className={`flex size-9 items-center justify-center rounded-lg ${tones[tone]}`}>{icon}</div>
      <p className="mt-3 text-sm text-slate-500">{label}</p>
      <p className="mt-0.5 break-words text-xl font-semibold text-slate-900">{money ? formatPenceAsGBP(value) : value}</p>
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
