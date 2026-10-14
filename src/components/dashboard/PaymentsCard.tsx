"use client";

import Link from "next/link";
import { HandCoins, TrendingDown, TrendingUp } from "lucide-react";
import { Card } from "@/components/ui/display";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { PaymentsDashboardDto } from "@/server/invoices";

/**
 * "Money in" — quarterly takings, who paid, and how. Pure CSS bars (no chart
 * library); the current quarter is the emphasised bar.
 */
export function PaymentsCard({ payments, className }: { payments: PaymentsDashboardDto; className?: string }) {
  const hasAny = payments.quarterly.some((q) => q.totalPence > 0);

  return (
    <Card className={cn("p-4 sm:p-6", className)}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
          <HandCoins className="size-5 text-primary-600" aria-hidden /> Money in
        </h2>
        <Link href="/invoices" className="text-sm font-medium text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400">
          View invoices
        </Link>
      </div>

      {!hasAny ? (
        <p className="mt-4 text-sm text-slate-500 dark:text-zinc-400">
          No payments yet — record one on any sent invoice and it will show here.
        </p>
      ) : (
        <>
          <div className="mt-4 grid grid-cols-1 gap-6 lg:grid-cols-[auto_1fr] lg:items-end">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">Paid this quarter</p>
              <p className="mt-1 text-3xl font-bold tracking-tight text-slate-900">{formatPenceAsGBP(payments.thisQuarterPence)}</p>
              <Delta pctChange={payments.pctChange} />
            </div>

            <QuarterBars quarterly={payments.quarterly} />
          </div>

          {payments.methodSplit.length > 0 ? (
            <p className="mt-3 text-xs text-slate-500 dark:text-zinc-400">
              {payments.methodSplit.map((m, i) => (
                <span key={m.method}>
                  {i > 0 ? " · " : null}
                  <span className="font-medium text-slate-700 dark:text-zinc-300">{m.method}</span> {formatPenceAsGBP(m.totalPence)}
                </span>
              ))}
            </p>
          ) : null}

          <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div className="min-w-0">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Top payers this quarter</h3>
              {payments.topPayers.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500 dark:text-zinc-400">Nothing received yet this quarter.</p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {payments.topPayers.map((p) => (
                    <li key={p.clientId ?? "none"} className="py-3">
                      {p.clientId ? (
                        <Link href={`/clients/${p.clientId}`} className="flex items-center justify-between gap-3 transition-opacity hover:opacity-80">
                          <span className="min-w-0 truncate text-sm font-medium text-slate-900">{p.name}</span>
                          <span className="flex shrink-0 items-baseline gap-2">
                            <span className="text-xs text-slate-500 dark:text-zinc-400">{p.count} payment{p.count === 1 ? "" : "s"}</span>
                            <span className="text-sm font-semibold text-slate-900">{formatPenceAsGBP(p.totalPence)}</span>
                          </span>
                        </Link>
                      ) : (
                        <span className="flex items-center justify-between gap-3">
                          <span className="min-w-0 truncate text-sm font-medium text-slate-900">{p.name}</span>
                          <span className="flex shrink-0 items-baseline gap-2">
                            <span className="text-xs text-slate-500 dark:text-zinc-400">{p.count} payment{p.count === 1 ? "" : "s"}</span>
                            <span className="text-sm font-semibold text-slate-900">{formatPenceAsGBP(p.totalPence)}</span>
                          </span>
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <div className="min-w-0">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Recent payments</h3>
              {payments.recent.length === 0 ? (
                <p className="mt-2 text-sm text-slate-500 dark:text-zinc-400">No payments recorded yet.</p>
              ) : (
                <ul className="mt-2 divide-y divide-slate-100">
                  {payments.recent.map((p) => (
                    <li key={p.paymentId} className="py-3">
                      <Link href={`/invoices/${p.invoiceId}`} className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 transition-opacity hover:opacity-80">
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-slate-900">{p.clientName}</span>
                          <span className="block truncate text-xs text-slate-500 dark:text-zinc-400">
                            {p.invoiceNumber} · {formatDate(p.receivedAt)}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-2">
                          {p.method ? (
                            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-600">
                              {p.method.replaceAll("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
                            </span>
                          ) : null}
                          <span className="text-sm font-semibold text-emerald-700 dark:text-emerald-400">{formatPenceAsGBP(p.amountPence)}</span>
                        </span>
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </>
      )}
    </Card>
  );
}

function Delta({ pctChange }: { pctChange: number | null }) {
  if (pctChange === null) {
    return <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">vs last quarter — no prior payments</p>;
  }
  const up = pctChange >= 0;
  return (
    <p className={cn("mt-1 flex items-center gap-1 text-xs font-medium", up ? "text-emerald-700 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
      {up ? <TrendingUp className="size-3.5" aria-hidden /> : <TrendingDown className="size-3.5" aria-hidden />}
      {up ? "↑" : "↓"} {Math.abs(pctChange)}% vs last quarter
    </p>
  );
}

function QuarterBars({ quarterly }: { quarterly: PaymentsDashboardDto["quarterly"] }) {
  const max = Math.max(...quarterly.map((q) => q.totalPence), 1);
  return (
    <div className="flex items-end gap-3" role="img" aria-label="Money received by quarter">
      {quarterly.map((q, i) => {
        const current = i === quarterly.length - 1;
        const height = q.totalPence > 0 ? Math.max(Math.round((q.totalPence / max) * 96), 6) : 2;
        return (
          <div key={q.label} className="flex min-w-0 flex-1 flex-col items-center gap-1.5">
            <div
              className={cn("w-full rounded-t-md transition-colors", current ? "bg-emerald-500" : "bg-emerald-200 hover:bg-emerald-300")}
              style={{ height: `${height}px` }}
              role="img"
              title={`${q.label}: ${formatPenceAsGBP(q.totalPence)}`}
              aria-label={`${q.label}: ${formatPenceAsGBP(q.totalPence)}${q.count === 1 ? ", 1 payment" : `, ${q.count} payments`}`}
            />
            <span className={cn("text-[11px] leading-none", current ? "font-semibold text-slate-900" : "text-slate-500 dark:text-zinc-400")}>{q.label}</span>
          </div>
        );
      })}
    </div>
  );
}