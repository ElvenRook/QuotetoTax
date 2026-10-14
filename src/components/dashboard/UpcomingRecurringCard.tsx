"use client";

import { useState } from "react";
import Link from "next/link";
import { RefreshCw, XCircle, Play } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import type { RecurringFrequency } from "@prisma/client";

export interface UpcomingRecurringItem {
  id: string;
  title: string;
  clientName: string | null;
  frequency: RecurringFrequency;
  nextRunAt: string;
  lineItems: { description: string; unitCostPence: number | null }[];
  remindDaysBefore: number;
}

const FREQ_LABELS: Record<RecurringFrequency, string> = {
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  ANNUALLY: "Annually",
};

export function UpcomingRecurringCard({
  dueNow,
  upcoming,
  className,
  onAction,
}: {
  dueNow: UpcomingRecurringItem[];
  upcoming: UpcomingRecurringItem[];
  className?: string;
  onAction?: () => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [generatedId, setGeneratedId] = useState<string | null>(null);
  const [cancelledId, setCancelledId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (dueNow.length === 0 && upcoming.length === 0) return null;

  async function generateInvoice(item: UpcomingRecurringItem) {
    setBusyId(item.id);
    setError(null);
    try {
      await clientApi(`/api/recurring-invoices/${item.id}/generate`, { method: "POST" });
      setGeneratedId(item.id);
      onAction?.();
    } catch (e) {
      setError(errorMessage(e, "Could not generate invoice"));
    } finally {
      setBusyId(null);
    }
  }

  async function cancelRecurring(item: UpcomingRecurringItem) {
    setBusyId(item.id);
    setError(null);
    try {
      await clientApi(`/api/recurring-invoices/${item.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled from dashboard" }),
      });
      setCancelledId(item.id);
      onAction?.();
    } catch (e) {
      setError(errorMessage(e, "Could not cancel recurring invoice"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className={className}>
      <div className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <RefreshCw className="size-5 text-amber-700 dark:text-amber-400" aria-hidden /> Recurring invoices
          </h2>
          <Link href="/recurring-invoices" className="text-sm font-medium text-primary-700 dark:text-primary-400 hover:text-primary-800 dark:hover:text-primary-400">
            View all
          </Link>
        </div>

        {error ? (
          <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        {dueNow.length > 0 ? (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-amber-700 dark:text-amber-400">Ready to generate</p>
            <ul className="mt-2 divide-y divide-slate-100">
              {dueNow.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
                  <Link
                    href={`/recurring-invoices/${item.id}`}
                    className="min-w-0 flex-1 transition-opacity hover:opacity-80"
                  >
                    <p className="truncate text-sm font-medium text-slate-900">
                      {item.title}
                      {item.clientName ? <span className="font-normal text-slate-500 dark:text-zinc-400"> — {item.clientName}</span> : null}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                      {FREQ_LABELS[item.frequency]}
                    </p>
                  </Link>
                  <Button
                    type="button"
                    variant="secondary"
                    size="md"
                    loading={busyId === item.id}
                    loadingLabel="Generating…"
                    disabled={generatedId === item.id || cancelledId === item.id}
                    onClick={() => void generateInvoice(item)}
                    icon={generatedId === item.id ? undefined : <Play className="size-4" aria-hidden />}
                  >
                    {generatedId === item.id ? "Invoice created" : "Generate"}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="md"
                    disabled={generatedId === item.id || cancelledId === item.id}
                    onClick={() => void cancelRecurring(item)}
                    className="text-slate-500 dark:text-zinc-400 hover:text-red-500"
                    icon={<XCircle className="size-4" aria-hidden />}
                  >
                    Cancel
                  </Button>
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {upcoming.length > 0 ? (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Upcoming</p>
            <ul className="mt-2 divide-y divide-slate-100">
              {upcoming.map((item) => (
                <li key={item.id} className="flex items-center gap-x-4 py-2">
                  <Link
                    href={`/recurring-invoices/${item.id}`}
                    className="min-w-0 flex-1 transition-opacity hover:opacity-80"
                  >
                    <p className="truncate text-sm font-medium text-slate-900">
                      {item.title}
                      {item.clientName ? <span className="font-normal text-slate-500 dark:text-zinc-400"> — {item.clientName}</span> : null}
                    </p>
                    <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                      {FREQ_LABELS[item.frequency]}
                      {` · next ${new Date(item.nextRunAt).toLocaleDateString("en-GB")}`}
                    </p>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </Card>
  );
}
