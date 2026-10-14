"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Pause, Play, XCircle } from "lucide-react";
import { Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { formatPenceAsGBP, formatBpAsPercent, mulBp } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { clientApi, errorMessage } from "@/lib/client-api";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { CATEGORY_LABELS } from "@/lib/calc/types";
import { parseAttributes } from "@/lib/spec";
import type { RecurringInvoiceDto } from "@/server/recurring-invoices";

const FREQ_LABELS: Record<string, string> = {
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
  QUARTERLY: "Quarterly",
  ANNUALLY: "Annually",
};

const STATUS_STYLES: Record<string, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700",
  PAUSED: "bg-amber-50 text-amber-700",
  COMPLETED: "bg-slate-100 text-slate-600",
  CANCELLED: "bg-red-50 text-red-600",
};

export function RecurringInvoiceDetailPage({ recurringInvoiceId }: { recurringInvoiceId: string }) {
  const router = useRouter();
  const confirm = useConfirm();
  const { data: recurring, error, loading, refetch } = useAsyncData<RecurringInvoiceDto>(
    (signal) => clientApi<{ recurring: RecurringInvoiceDto }>(`/api/recurring-invoices/${recurringInvoiceId}`, { signal }).then((d) => d.recurring),
    [recurringInvoiceId],
    { errorFallback: "Failed to load recurring invoice" },
  );
  useRefreshOnFocus(refetch);
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  async function pause() {
    setBusy(true);
    setActionError(null);
    try {
      await clientApi(`/api/recurring-invoices/${recurringInvoiceId}/pause`, { method: "POST" });
      refetch();
    } catch (e) {
      setActionError(errorMessage(e, "Failed to pause"));
    } finally {
      setBusy(false);
    }
  }

  async function resume() {
    setBusy(true);
    setActionError(null);
    try {
      await clientApi(`/api/recurring-invoices/${recurringInvoiceId}/resume`, { method: "POST" });
      refetch();
    } catch (e) {
      setActionError(errorMessage(e, "Failed to resume"));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    const ok = await confirm({ title: "Cancel recurring invoice", message: "Cancel this recurring invoice? No more invoices will be generated.", confirmLabel: "Cancel invoice", variant: "danger" });
    if (!ok) return;
    setBusy(true);
    setActionError(null);
    try {
      await clientApi(`/api/recurring-invoices/${recurringInvoiceId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled by user" }),
      });
      refetch();
    } catch (e) {
      setActionError(errorMessage(e, "Failed to cancel"));
    } finally {
      setBusy(false);
    }
  }

  async function generate() {
    setBusy(true);
    setActionError(null);
    try {
      const result = await clientApi<{ invoiceId: string; invoiceNumber: string }>(`/api/recurring-invoices/${recurringInvoiceId}/generate`, { method: "POST" });
      router.push(`/invoices/${result.invoiceId}`);
    } catch (e) {
      setActionError(errorMessage(e, "Failed to generate invoice"));
      setBusy(false);
    }
  }

  if (loading) {
    return <Card className="flex items-center justify-center p-12"><Spinner className="size-6 text-slate-500 dark:text-zinc-400" /></Card>;
  }

  if (error && !recurring) {
    return (
      <Card className="p-6 text-center">
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        <Button variant="secondary" className="mt-4" onClick={() => router.push("/recurring-invoices")}>Back</Button>
      </Card>
    );
  }

  if (!recurring) return null;

  const isActive = recurring.status === "ACTIVE";
  const isPaused = recurring.status === "PAUSED";

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{recurring.title}</h1>
          <div className="mt-1 flex items-center gap-2 text-sm text-slate-500 dark:text-zinc-400">
            <span className={`rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[recurring.status]}`}>
              {recurring.status}
            </span>
            <span>{FREQ_LABELS[recurring.frequency]}</span>
            {recurring.client?.companyName || recurring.client?.name ? <span>· {recurring.client?.companyName || recurring.client?.name}</span> : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {isActive ? (
            <>
              <Button variant="secondary" size="md" onClick={pause} disabled={busy}>
                <Pause className="mr-1.5 size-4" aria-hidden /> Pause
              </Button>
              <Button size="md" onClick={generate} disabled={busy}>
                Generate invoice
              </Button>
            </>
          ) : isPaused ? (
            <>
              <Button variant="secondary" size="md" onClick={resume} disabled={busy}>
                <Play className="mr-1.5 size-4" aria-hidden /> Resume
              </Button>
              <Button variant="ghost" size="md" onClick={cancel} disabled={busy} className="text-slate-500 dark:text-zinc-400 hover:text-red-500">
                <XCircle className="mr-1.5 size-4" aria-hidden /> Cancel
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {error || actionError ? (
        <Card className="border-red-200 bg-red-50 p-4 text-sm text-red-700">{error || actionError}</Card>
      ) : null}

      <Card className="p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Schedule</p>
            <p className="mt-1 text-sm text-slate-900">
              {FREQ_LABELS[recurring.frequency]}
              {recurring.interval > 1 ? ` (every ${recurring.interval})` : ""}
              {recurring.dayOfMonth ? ` on day ${recurring.dayOfMonth}` : ""}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Next run</p>
            <p className="mt-1 text-sm text-slate-900">{formatDate(recurring.nextRunAt)}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Start date</p>
            <p className="mt-1 text-sm text-slate-900">{formatDate(recurring.startAt)}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Invoices generated</p>
            <p className="mt-1 text-sm text-slate-900">{recurring.generatedCount}</p>
          </div>
          {recurring.endAfterCount ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">End after</p>
              <p className="mt-1 text-sm text-slate-900">{recurring.endAfterCount} invoices</p>
            </div>
          ) : null}
          {recurring.endAt ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">End date</p>
              <p className="mt-1 text-sm text-slate-900">{formatDate(recurring.endAt)}</p>
            </div>
          ) : null}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Remind before</p>
            <p className="mt-1 text-sm text-slate-900">{recurring.remindDaysBefore} days</p>
          </div>
        </div>
        {recurring.description ? (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-zinc-400">Description</p>
            <p className="mt-1 text-sm text-slate-700 dark:text-zinc-300">{recurring.description}</p>
          </div>
        ) : null}
      </Card>

      {/* Line items */}
      <Card className="p-6">
        <h2 className="text-sm font-semibold text-slate-900">Line items</h2>
        <div className="mt-3 space-y-3">
          {recurring.lineItems.map((li) => {
            const attrs = parseAttributes(li.attributesJson);
            const subtotal = li.labourHours && li.labourRatePencePerHour
              ? li.labourHours * li.labourRatePencePerHour
              : li.unitCostPence != null
                ? li.unitCostPence * li.quantity
                : 0;
            const vatAmount = mulBp(subtotal, li.vatRateBp);
            return (
              <div key={li.id} className="rounded-lg border border-slate-100 p-3">
                <div className="flex items-center justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="rounded bg-slate-100 px-1.5 py-0.5 text-xs font-medium text-slate-600">
                        {CATEGORY_LABELS[li.category]}
                      </span>
                      <p className="truncate text-sm font-medium text-slate-900">{li.description}</p>
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">
                      {li.labourHours
                        ? `${li.labourHours} hrs × ${formatPenceAsGBP(li.labourRatePencePerHour ?? 0)}/hr`
                        : `${li.quantity} ${li.unit || "unit"}`}
                      {li.markupBp ? ` + ${(li.markupBp / 100).toFixed(li.markupBp % 100 === 0 ? 0 : 2)}% markup` : ""}
                      {` · VAT ${formatBpAsPercent(li.vatRateBp)}`}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="text-sm font-medium text-slate-900">{formatPenceAsGBP(subtotal)}</span>
                    {vatAmount > 0 ? (
                      <span className="block text-xs text-slate-500 dark:text-zinc-400">+ {formatPenceAsGBP(vatAmount)} VAT</span>
                    ) : null}
                  </div>
                </div>
                {attrs.length > 0 ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {attrs.map((a, i) => (
                      <span key={i} className="rounded bg-slate-50 px-2 py-0.5 text-xs text-slate-600">
                        {a.label}: {a.value}
                      </span>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>
        {/* Totals summary */}
        <div className="mt-4 border-t border-slate-200 pt-4 space-y-1.5 text-sm">
          {(() => {
            let net = 0;
            let vat = 0;
            for (const li of recurring.lineItems) {
              const subtotal = li.labourHours && li.labourRatePencePerHour
                ? li.labourHours * li.labourRatePencePerHour
                : li.unitCostPence != null
                  ? li.unitCostPence * li.quantity
                  : 0;
              net += subtotal;
              vat += mulBp(subtotal, li.vatRateBp);
            }
            return (
              <>
                <div className="flex justify-between text-slate-600">
                  <span>Net</span>
                  <span>{formatPenceAsGBP(net)}</span>
                </div>
                <div className="flex justify-between text-slate-600">
                  <span>VAT</span>
                  <span>{formatPenceAsGBP(vat)}</span>
                </div>
                <div className="flex justify-between border-t border-slate-200 pt-1.5 font-semibold text-slate-900">
                  <span>Total (excl. VAT)</span>
                  <span>{formatPenceAsGBP(net)}</span>
                </div>
                <div className="flex justify-between font-semibold text-slate-900">
                  <span>Total (incl. VAT)</span>
                  <span>{formatPenceAsGBP(net + vat)}</span>
                </div>
              </>
            );
          })()}
        </div>
      </Card>

      {recurring.cancelledReason ? (
        <Card className="border-red-200 bg-red-50 p-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-600 dark:text-red-400">Cancellation reason</p>
          <p className="mt-1 text-sm text-red-700">{recurring.cancelledReason}</p>
        </Card>
      ) : null}
    </div>
  );
}
