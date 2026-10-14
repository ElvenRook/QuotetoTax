"use client";

import { useState } from "react";
import Link from "next/link";
import { ClipboardList, FilePlus2 } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { clientApi, errorMessage } from "@/lib/client-api";

export interface InvoicingDueItem {
  quoteId: string;
  quoteNumber: string;
  title: string;
  clientName: string | null;
  grandTotalPence: number;
  completionDate: string | null;
}

export function InvoicingDueCard({
  items,
  className,
  onInvoiced,
}: {
  items: InvoicingDueItem[];
  className?: string;
  onInvoiced?: (quoteId: string) => void;
}) {
  const [busyId, setBusyId] = useState<string | null>(null);
  const [createdId, setCreatedId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (items.length === 0) return null;

  async function createInvoice(item: InvoicingDueItem) {
    setBusyId(item.quoteId);
    setError(null);
    try {
      // One-click quote → job → invoice: auto-create a job, then invoice from it
      // so the invoice always reflects the job's cost data.
      const jobData = await clientApi<{ job: { id: string } }>(`/api/quotations/${item.quoteId}/accept-to-job`, {
        method: "POST",
      });
      await clientApi(`/api/jobs/${jobData.job.id}/create-invoice`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      setCreatedId(item.quoteId);
      onInvoiced?.(item.quoteId);
    } catch (e) {
      setError(errorMessage(e, "Could not create the invoice"));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <Card className={className}>
      <div className="p-4 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-900">
            <ClipboardList className="size-5 text-primary-600" aria-hidden /> Time to invoice
          </h2>
          <p className="text-sm text-slate-500 dark:text-zinc-400">Accepted quotations with no job yet</p>
        </div>

        <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">
          Creates a job from the quotation, then generates the invoice from the job. You can add extra costs before sending.
        </p>

        {error ? (
          <p role="alert" className="mt-3 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <ul className="mt-3 divide-y divide-slate-100">
          {items.map((item) => (
            <li key={item.quoteId} className="flex flex-wrap items-center gap-x-4 gap-y-2 py-3">
              <Link
                href={`/quotations/${item.quoteId}`}
                className="min-w-0 flex-1 transition-opacity hover:opacity-80"
              >
                <p className="truncate text-sm font-medium text-slate-900">{item.title || item.quoteNumber}</p>
                <p className="truncate text-xs text-slate-500 dark:text-zinc-400">
                  {item.quoteNumber}
                  {item.clientName ? ` · ${item.clientName}` : ""}
                  {item.completionDate ? ` · completed ${formatDate(item.completionDate)}` : ""}
                </p>
              </Link>
              <span className="text-sm font-semibold text-slate-900">{formatPenceAsGBP(item.grandTotalPence)}</span>
              <Button
                type="button"
                variant="secondary"
                size="md"
                loading={busyId === item.quoteId}
                loadingLabel="Creating…"
                disabled={createdId === item.quoteId}
                onClick={() => void createInvoice(item)}
                icon={createdId === item.quoteId ? undefined : <FilePlus2 className="size-4" aria-hidden />}
              >
                {createdId === item.quoteId ? "Invoice created" : "Create invoice"}
              </Button>
            </li>
          ))}
        </ul>
      </div>
    </Card>
  );
}
