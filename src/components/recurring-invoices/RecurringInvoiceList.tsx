"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Plus, RefreshCw } from "lucide-react";
import { Card, EmptyState, PageHeader, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatDate } from "@/lib/format";
import type { RecurringFrequency, RecurringInvoiceStatus } from "@prisma/client";

interface RecurringInvoiceSummary {
  id: string;
  title: string;
  clientName: string | null;
  frequency: RecurringFrequency;
  status: RecurringInvoiceStatus;
  nextRunAt: string;
  generatedCount: number;
  createdAt: string;
}

const STATUS_STYLES: Record<RecurringInvoiceStatus, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700",
  PAUSED: "bg-amber-50 text-amber-700",
  COMPLETED: "bg-slate-100 text-slate-600",
  CANCELLED: "bg-red-50 text-red-600",
};

const FREQ_LABELS: Record<RecurringFrequency, string> = {
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  ANNUALLY: "Annually",
};

export function RecurringInvoiceListPage() {
  const [items, setItems] = useState<RecurringInvoiceSummary[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cancelledRef = useRef(false);

  const load = useCallback(() => {
    setLoading(true);
    clientApi<{ items: RecurringInvoiceSummary[] }>("/api/recurring-invoices")
      .then((data) => {
        if (cancelledRef.current) return;
        setItems(data.items);
      })
      .catch((e) => {
        if (cancelledRef.current) return;
        setError(errorMessage(e, "Failed to load recurring invoices"));
      })
      .finally(() => {
        if (cancelledRef.current) return;
        setLoading(false);
      });
  }, []);

  useEffect(() => {
    cancelledRef.current = false;
    async function run() {
      await load();
    }
    void run();
    return () => { cancelledRef.current = true; };
  }, [load]);

  return (
    <div>
      <PageHeader
        title="Recurring invoices"
        description="Templates that automatically generate invoices on a schedule."
        icon={<RefreshCw className="size-5" aria-hidden />}
        actions={
          <Link href="/recurring-invoices/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
            <Plus className="size-4" aria-hidden /> New recurring
          </Link>
        }
      />

      {error ? (
        <div className="mt-6 rounded-lg bg-red-50 px-4 py-8 text-center">
          <p role="alert" className="text-sm text-red-700">{error}</p>
          <Button variant="secondary" className="mt-3" onClick={load}>Retry</Button>
        </div>
      ) : loading ? (
        <div className="mt-6 flex justify-center py-16"><Spinner /></div>
      ) : items.length === 0 ? (
        <div className="mt-6">
          <EmptyState
            icon={<RefreshCw className="size-8" />}
            title="No recurring invoices"
            description="Set up a recurring invoice template to automatically generate invoices on a schedule."
            action={
              <Link href="/recurring-invoices/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
                <Plus className="size-4" aria-hidden /> New recurring
              </Link>
            }
          />
        </div>
      ) : (
        <div className="mt-6">
          <Card className="divide-y divide-slate-100">
            {items.map((item) => (
              <Link key={item.id} href={`/recurring-invoices/${item.id}`} className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-slate-50">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-slate-900">{item.title}</p>
                  <p className="text-xs text-slate-500">
                    {FREQ_LABELS[item.frequency]}
                    {item.clientName ? ` · ${item.clientName}` : ""}
                    {` · ${item.generatedCount} generated`}
                  </p>
                </div>
                <span className="text-xs text-slate-500">{formatDate(item.nextRunAt)}</span>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[item.status]}`}>
                  {item.status}
                </span>
              </Link>
            ))}
          </Card>
        </div>
      )}
    </div>
  );
}
