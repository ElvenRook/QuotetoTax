"use client";

import { useState } from "react";
import Link from "next/link";
import { FileText, Plus, TrendingUp, Banknote, ArrowRight, LayoutDashboard, ReceiptText, AlertTriangle, Sparkles, HandCoins } from "lucide-react";
import { Card, EmptyState, Spinner, PageHeader, StatusBadge, InvoiceStatusBadge } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";
import type { QuoteDto } from "@/server/quotations";
import type { InvoiceDto, PaymentsDashboardDto } from "@/server/invoices";
import { InvoicingDueCard, type InvoicingDueItem } from "@/components/dashboard/InvoicingDueCard";
import { UpcomingRecurringCard, type UpcomingRecurringItem } from "@/components/dashboard/UpcomingRecurringCard";
import { UpcomingRemindersCard } from "@/components/dashboard/UpcomingRemindersCard";
import { PaymentsCard } from "@/components/dashboard/PaymentsCard";
import { MileageYtdCard } from "@/components/dashboard/MileageYtdCard";
import { JobProfitabilityCard } from "@/components/dashboard/JobProfitabilityCard";
import { VatLiabilityCard } from "@/components/dashboard/VatLiabilityCard";
import { UnmatchedTransactionsCard } from "@/components/dashboard/UnmatchedTransactionsCard";
import { TaxYearSummaryCard } from "@/components/dashboard/TaxYearSummaryCard";
import { TodayRouteCard } from "@/components/dashboard/TodayRouteCard";
import { TodayScheduleCard } from "@/components/dashboard/TodayScheduleCard";
import { ActivityFeed } from "@/components/dashboard/ActivityFeed";
import { TeamMetricsCard } from "@/components/dashboard/TeamMetricsCard";
import { UserMetricsCard } from "@/components/dashboard/UserMetricsCard";
import { ComplianceSummaryCard } from "@/components/dashboard/ComplianceSummaryCard";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { useRealtimeSync } from "@/components/ui/useRealtimeSync";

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
  receivables?: {
    outstandingPence: number;
    paidPence: number;
    overdueCount: number;
    overduePence: number;
    recent: InvoiceDto[];
    overdueInvoices: Array<{ id: string; invoiceNumber: string; client: { name: string; companyName: string | null } | null; outstandingPence: number; dueAt: string | null }>;
    payments: PaymentsDashboardDto;
  };
  invoicingDue: InvoicingDueItem[];
  recurringReminders?: {
    dueNow: UpcomingRecurringItem[];
    upcomingReminders: UpcomingRecurringItem[];
  };
}

export function Dashboard() {
  const { data: stats, error, refetch } = useAsyncData<DashboardStats>(
    (signal) => clientApi<DashboardStats>("/api/dashboard/stats", { signal }),
    [],
  );
  useRefreshOnFocus(refetch);
  useRealtimeSync(refetch);

  const { data: recurring } = useAsyncData<{ dueNow: UpcomingRecurringItem[]; upcomingReminders: UpcomingRecurringItem[] }>(
    (signal) => clientApi<{ dueNow: UpcomingRecurringItem[]; upcomingReminders: UpcomingRecurringItem[] }>("/api/recurring-invoices/sweep", { method: "POST", signal }),
    [],
  );

  if (error) {
    return (
      <div>
        <PageHeader title="Dashboard" />
        <div className="mt-6 rounded-lg bg-red-50 px-4 py-8 text-center">
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
          <Button
            variant="secondary"
            size="md"
            className="mt-3"
            onClick={() => {
              refetch();
            }}
          >
            Try again
          </Button>
        </div>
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
        <MetricCard
          label="Paid this quarter"
          value={stats.receivables?.payments.thisQuarterPence ?? 0}
          icon={<HandCoins className="size-5" aria-hidden />}
          tone="teal"
          money
          caption={paidCaption(stats.receivables?.payments.pctChange ?? null)}
        />
      </div>

      <TodayRouteCard className="mt-6" />
      <TodayScheduleCard className="mt-6" />

      {stats.receivables?.payments ? <PaymentsCard payments={stats.receivables.payments} className="mt-6" /> : null}

      <InvoicingDueCard items={stats.invoicingDue} className="mt-6" onInvoiced={() => refetch()} />

      {recurring ? (
        <UpcomingRecurringCard
          dueNow={recurring.dueNow}
          upcoming={recurring.upcomingReminders}
          className="mt-6"
          onAction={() => refetch()}
        />
      ) : null}

      <UpcomingRemindersCard className="mt-6" />

      <MileageYtdCard className="mt-6" />

      <JobProfitabilityCard className="mt-6" />

      <VatLiabilityCard className="mt-6" />

      <TaxYearSummaryCard className="mt-6" />

      <UnmatchedTransactionsCard className="mt-6" />

      <ComplianceSummaryCard className="mt-6" />

      {stats.receivables ? <ReceivablesCard receivables={stats.receivables} className="mt-6" /> : null}

      <div className="mt-6 grid gap-3 sm:grid-cols-3 lg:grid-cols-6">
        <StatusPill label="Drafts" count={stats.counts.DRAFT} color="bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300" href="/quotations?status=DRAFT" />
        <StatusPill label="Sent" count={stats.counts.SENT} color="bg-blue-50 text-blue-700" href="/quotations?status=SENT" />
        <StatusPill label="Accepted" count={stats.counts.ACCEPTED} color="bg-green-50 text-green-700" href="/quotations?status=ACCEPTED" />
        <StatusPill label="Rejected" count={stats.counts.REJECTED} color="bg-red-50 text-red-700" href="/quotations?status=REJECTED" />
        <StatusPill label="Expired" count={stats.counts.EXPIRED} color="bg-amber-50 text-amber-700" href="/quotations?status=EXPIRED" />
        <StatusPill label="Archived" count={stats.counts.ARCHIVED} color="bg-slate-100 text-slate-500 dark:bg-zinc-800 dark:text-zinc-500" href="/quotations?status=ARCHIVED" />
      </div>

      <div className="mt-6 grid gap-6 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <PipelineStrip counts={stats.counts} />
        </div>
        <div className="space-y-6">
          <UserMetricsCard />
          <TeamMetricsCard />
          <ActivityFeed />
        </div>
      </div>

      <div className="mt-8">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold text-slate-900 dark:text-zinc-100">Recent quotations</h2>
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
            <Card className="divide-y divide-slate-100 dark:divide-zinc-800">
              {stats.recent.map((q) => (
                <Link key={q.id} href={`/quotations/${q.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-zinc-800">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">{q.title || q.quoteNumber}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-500">
                      {q.quoteNumber} · {q.client ? q.client.companyName || q.client.name : "No client"} · {formatDate(q.createdAt)}
                    </p>
                  </div>
                  {q.grandTotalPence !== null ? (
                    <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(q.grandTotalPence)}</span>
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
  caption,
}: {
  label: string;
  value: number;
  icon: React.ReactNode;
  tone: "indigo" | "sky" | "emerald" | "amber" | "teal";
  money?: boolean;
  caption?: string;
}) {
  const tones = {
    indigo: "from-indigo-500 via-indigo-600 to-violet-700",
    sky: "from-sky-400 via-sky-500 to-blue-600",
    emerald: "from-emerald-400 via-emerald-500 to-teal-600",
    amber: "from-amber-400 via-amber-500 to-orange-600",
    teal: "from-teal-400 via-teal-500 to-emerald-600",
  };
  return (
    <Card className={cn("group relative overflow-hidden bg-gradient-to-br p-4 text-white shadow-md transition-shadow hover:shadow-lg", tones[tone])}>
      <div className="pointer-events-none absolute -right-4 -top-6 size-24 rounded-full bg-white/10 blur-xl" aria-hidden />
      <div className="pointer-events-none absolute -bottom-8 -left-4 size-20 rounded-full bg-white/10 blur-lg" aria-hidden />
      <div className="relative">
        <div className="flex size-10 items-center justify-center rounded-xl bg-white/20 shadow-sm ring-1 ring-white/30 backdrop-blur-sm">{icon}</div>
        <p className="mt-3 text-sm font-medium text-white/80">{label}</p>
        <p className="mt-0.5 break-words text-2xl font-bold tracking-tight">{money ? formatPenceAsGBP(value) : value}</p>
        {caption ? <p className="mt-1 text-xs font-medium text-white/70">{caption}</p> : null}
      </div>
    </Card>
  );
}

function paidCaption(pctChange: number | null): string {
  if (pctChange === null) return "vs last quarter — no prior payments";
  return pctChange >= 0 ? `↑ ${pctChange}% vs last quarter` : `↓ ${Math.abs(pctChange)}% vs last quarter`;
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

function ReceivablesCard({ receivables, className }: { receivables: NonNullable<DashboardStats["receivables"]>; className?: string }) {
  const overdue = receivables.overdueInvoices;
  const [summary, setSummary] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);

  async function summarize() {
    setAiBusy(true);
    setAiError(null);
    setSummary(null);
    try {
      const data = await clientApi<{ output?: { summary?: string } }>("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          action: "summarizeReceivables",
          input: {
            outstandingPence: receivables.outstandingPence,
            overdueCount: receivables.overdueCount,
            overduePence: receivables.overduePence,
            overdueInvoices: overdue.map((inv) => ({
              invoiceNumber: inv.invoiceNumber,
              outstandingPence: inv.outstandingPence,
              daysLate: inv.dueAt ? Math.max(0, Math.floor((Date.now() - new Date(`${inv.dueAt}T00:00:00`).getTime()) / 86_400_000)) : 0,
            })),
          },
        }),
      });
      if (data.output?.summary) setSummary(data.output.summary);
    } catch (e) {
      setAiError(errorMessage(e, "Could not summarise receivables"));
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <Card className={cn("p-4 sm:p-6", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900 dark:text-zinc-100">
          <ReceiptText className="size-5 text-primary-600" aria-hidden /> Receivables
        </h2>
        <div className="flex items-center gap-2">
          <Button type="button" variant="secondary" size="sm" loading={aiBusy} loadingLabel="Summarising…" onClick={() => void summarize()} icon={<Sparkles className="size-4" aria-hidden />}>
            AI summary
          </Button>
          <Link href="/invoices" className="text-sm font-medium text-primary-700 hover:text-primary-800">
            View all invoices
          </Link>
        </div>
      </div>

      {summary ? (
        <p className="mt-4 rounded-lg bg-indigo-50/70 p-3 text-sm text-slate-700 dark:text-zinc-300">{summary}</p>
      ) : null}
      {aiError ? (
        <p className="mt-4 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{aiError}</p>
      ) : null}

      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <MiniStat label="Outstanding" value={formatPenceAsGBP(receivables.outstandingPence)} className="text-slate-900 dark:text-zinc-100" />
        <MiniStat label="Paid (all time)" value={formatPenceAsGBP(receivables.paidPence)} className="text-emerald-600" />
        <MiniStat label="Overdue" value={formatPenceAsGBP(receivables.overduePence)} className={receivables.overduePence > 0 ? "text-red-600" : "text-slate-900 dark:text-zinc-100"} />
        <MiniStat label="Overdue count" value={String(receivables.overdueCount)} className={receivables.overdueCount > 0 ? "text-red-600" : "text-slate-900 dark:text-zinc-100"} />
      </div>

      {overdue.length > 0 ? (
        <div className="mt-4 rounded-lg border border-red-100 bg-red-50/60 p-3">
          <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-red-700">
            <AlertTriangle className="size-3.5" aria-hidden /> Overdue
          </p>
          <ul className="mt-2 divide-y divide-red-100/70">
            {overdue.map((inv) => (
              <li key={inv.id}>
                <Link href={`/invoices/${inv.id}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm transition-opacity hover:opacity-80">
                  <span className="min-w-0 truncate font-medium text-red-800">
                    {inv.invoiceNumber}
                    {inv.client ? <span className="ml-2 font-normal text-red-600">{inv.client.companyName || inv.client.name}</span> : null}
                  </span>
                  <span className="flex items-center gap-2">
                    <span className="text-red-700">{formatPenceAsGBP(inv.outstandingPence)}</span>
                    {inv.dueAt ? <span className="text-xs text-red-500">due {formatDate(inv.dueAt)}</span> : null}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      ) : receivables.recent.length > 0 ? (
        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-400 dark:text-zinc-500">Recent invoices</p>
          <div className="mt-2 divide-y divide-slate-100 dark:divide-zinc-800">
            {receivables.recent.slice(0, 3).map((inv) => (
              <Link key={inv.id} href={`/invoices/${inv.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-1 py-2.5 transition-colors hover:bg-slate-50 dark:hover:bg-zinc-800">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">{inv.title || inv.invoiceNumber}</p>
                  <p className="text-xs text-slate-500 dark:text-zinc-500">{inv.invoiceNumber}</p>
                </div>
                <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(inv.grandTotalPence)}</span>
                <InvoiceStatusBadge status={inv.status} />
              </Link>
            ))}
          </div>
        </div>
      ) : (
        <p className="mt-4 text-sm text-slate-500 dark:text-zinc-500">No invoices yet — invoice an accepted quotation to start tracking receivables.</p>
      )}
    </Card>
  );
}

function MiniStat({ label, value, className }: { label: string; value: string; className?: string }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3 dark:bg-zinc-900/50">
      <p className="text-xs font-medium text-slate-500 dark:text-zinc-500">{label}</p>
      <p className={cn("mt-0.5 text-lg font-bold tracking-tight", className)}>{value}</p>
    </div>
  );
}

function PipelineStrip({ counts, className }: { counts: DashboardStats["counts"]; className?: string }) {
  const stages = [
    { label: "Drafted", count: counts.DRAFT, bar: "bg-white/70", text: "text-white/80", dot: "bg-white/80" },
    { label: "Sent", count: counts.SENT, bar: "bg-blue-400", text: "text-blue-100", dot: "bg-blue-300" },
    { label: "Accepted", count: counts.ACCEPTED, bar: "bg-green-400", text: "text-green-100", dot: "bg-green-300" },
  ];
  const max = Math.max(counts.DRAFT, counts.SENT, counts.ACCEPTED, 1);
  const sentRate = counts.DRAFT ? Math.round((counts.SENT / counts.DRAFT) * 100) : 0;
  const acceptedRate = counts.SENT ? Math.round((counts.ACCEPTED / counts.SENT) * 100) : 0;
  const rates = [100, sentRate, acceptedRate];

  return (
    <Card
      className={cn(
        "border-0 bg-gradient-to-br from-violet-600 from-80% to-primary-800 p-4 shadow-[0_5px_0_0_#1e3a8a,0_16px_28px_-12px_rgba(30,64,175,0.55)] transition-all",
        "hover:-translate-y-0.5 hover:shadow-[0_7px_0_0_#1e3a8a,0_20px_32px_-12px_rgba(30,64,175,0.6)]",
        className,
      )}
    >
      <div className="flex items-center justify-between">
        <p className="text-sm font-semibold text-white">Pipeline</p>
        <Link href="/quotations?view=board" className="text-sm font-medium text-primary-100 hover:text-white">
          Open board
        </Link>
      </div>
      <div className="mt-4 flex flex-col gap-4 sm:flex-row sm:items-center">
        {stages.map((s, i) => (
          <div key={s.label} className="flex flex-1 items-center gap-3 sm:flex-row">
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-sm font-medium text-white/90">
                  <span className={cn("size-2 rounded-full", s.dot)} aria-hidden />
                  {s.label}
                </span>
                <span className="text-sm font-bold text-white">{s.count}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/25">
                <div
                  className={cn("h-1.5 rounded-full transition-all", s.bar)}
                  style={{ width: `${Math.round((s.count / max) * 100)}%` }}
                />
              </div>
              <p className={cn("mt-1 text-xs font-medium", s.text)}>{rates[i]}% of previous</p>
            </div>
            {i < stages.length - 1 ? (
              <ArrowRight className="hidden size-4 shrink-0 text-white/50 sm:block" aria-hidden />
            ) : null}
          </div>
        ))}
      </div>
    </Card>
  );
}
