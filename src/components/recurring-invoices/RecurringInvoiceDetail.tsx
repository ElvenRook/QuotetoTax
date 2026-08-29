"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pause, Play, XCircle } from "lucide-react";
import { Card, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { formatPenceAsGBP, formatBpAsPercent, mulBp } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { clientApi, errorMessage } from "@/lib/client-api";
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
  const [loading, setLoading] = useState(true);
  const [recurring, setRecurring] = useState<RecurringInvoiceDto | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const cancelledRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await clientApi<{ recurring: RecurringInvoiceDto }>(`/api/recurring-invoices/${recurringInvoiceId}`);
      if (cancelledRef.current) return;
      setRecurring(data.recurring);
    } catch (e) {
      if (cancelledRef.current) return;
      setError(errorMessage(e, "Failed to load recurring invoice"));
    } finally {
      if (cancelledRef.current) return;
      setLoading(false);
    }
  }, [recurringInvoiceId]);

  useEffect(() => {
    cancelledRef.current = false;
    async function run() {
      await load();
    }
    void run();
    return () => { cancelledRef.current = true; };
  }, [load]);

  async function pause() {
    setBusy(true);
    try {
      await clientApi(`/api/recurring-invoices/${recurringInvoiceId}/pause`, { method: "POST" });
      await load();
    } catch (e) {
      setError(errorMessage(e, "Failed to pause"));
    } finally {
      setBusy(false);
    }
  }

  async function resume() {
    setBusy(true);
    try {
      await clientApi(`/api/recurring-invoices/${recurringInvoiceId}/resume`, { method: "POST" });
      await load();
    } catch (e) {
      setError(errorMessage(e, "Failed to resume"));
    } finally {
      setBusy(false);
    }
  }

  async function cancel() {
    if (!confirm("Cancel this recurring invoice? No more invoices will be generated.")) return;
    setBusy(true);
    try {
      await clientApi(`/api/recurring-invoices/${recurringInvoiceId}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: "Cancelled by user" }),
      });
      await load();
    } catch (e) {
      setError(errorMessage(e, "Failed to cancel"));
    } finally {
      setBusy(false);
    }
  }

  async function generate() {
    setBusy(true);
    try {
      const result = await clientApi<{ invoiceId: string; invoiceNumber: string }>(`/api/recurring-invoices/${recurringInvoiceId}/generate`, { method: "POST" });
      router.push(`/invoices/${result.invoiceId}`);
    } catch (e) {
      setError(errorMessage(e, "Failed to generate invoice"));
      setBusy(false);
    }
  }

  if (loading) {
    return <Card className="flex items-center justify-center p-12"><Spinner className="size-6 text-slate-400" /></Card>;
  }

  if (error && !recurring) {
    return (
      <Card className="p-6 text-center">
        <p className="text-sm text-red-600">{error}</p>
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
          <div className="mt-1 flex items-center gap-2 text-sm text-slate-500">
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
              <Button variant="ghost" size="md" onClick={cancel} disabled={busy} className="text-slate-400 hover:text-red-500">
                <XCircle className="mr-1.5 size-4" aria-hidden /> Cancel
              </Button>
            </>
          ) : null}
        </div>
      </div>

      {error ? (
        <Card className="border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</Card>
      ) : null}

      <Card className="p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Schedule</p>
            <p className="mt-1 text-sm text-slate-900">
              {FREQ_LABELS[recurring.frequency]}
              {recurring.interval > 1 ? ` (every ${recurring.interval})` : ""}
              {recurring.dayOfMonth ? ` on day ${recurring.dayOfMonth}` : ""}
            </p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Next run</p>
            <p className="mt-1 text-sm text-slate-900">{formatDate(recurring.nextRunAt)}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Start date</p>
            <p className="mt-1 text-sm text-slate-900">{formatDate(recurring.startAt)}</p>
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Invoices generated</p>
            <p className="mt-1 text-sm text-slate-900">{recurring.generatedCount}</p>
          </div>
          {recurring.endAfterCount ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">End after</p>
              <p className="mt-1 text-sm text-slate-900">{recurring.endAfterCount} invoices</p>
            </div>
          ) : null}
          {recurring.endAt ? (
            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">End date</p>
              <p className="mt-1 text-sm text-slate-900">{formatDate(recurring.endAt)}</p>
            </div>
          ) : null}
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Remind before</p>
            <p className="mt-1 text-sm text-slate-900">{recurring.remindDaysBefore} days</p>
          </div>
        </div>
        {recurring.description ? (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Description</p>
            <p className="mt-1 text-sm text-slate-700">{recurring.description}</p>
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
                    <p className="mt-0.5 text-xs text-slate-500">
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
                      <span className="block text-xs text-slate-500">+ {formatPenceAsGBP(vatAmount)} VAT</span>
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
          <p className="text-xs font-semibold uppercase tracking-wide text-red-600">Cancellation reason</p>
          <p className="mt-1 text-sm text-red-700">{recurring.cancelledReason}</p>
        </Card>
      ) : null}
    </div>
  );
}
