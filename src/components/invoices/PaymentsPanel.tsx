"use client";

import { useState } from "react";
import { Banknote, CheckCircle2, Plus, Trash2, AlertTriangle, RotateCcw } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Select, MoneyInput } from "@/components/ui/inputs";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate, formatDateTime } from "@/lib/format";
import { clientApi, errorMessage } from "@/lib/client-api";
import type { InvoiceDto } from "@/server/invoices";

const PAYMENT_METHODS = ["BANK_TRANSFER", "CARD", "CHEQUE", "CASH", "STANDING_ORDER", "OTHER"] as const;

function statusBadge(status: string | null) {
  // null = CLEARED (backwards compat)
  if (status === "BOUNCED") {
    return <span className="rounded bg-red-100 px-1.5 py-0.5 text-[10px] font-medium text-red-700">Bounced</span>;
  }
  if (status === "PENDING") {
    return <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">Pending</span>;
  }
  // null or "CLEARED" — no badge shown (default state)
  return null;
}

export function PaymentsPanel({
  invoice,
  onUpdated,
  readOnly = false,
}: {
  invoice: InvoiceDto;
  onUpdated: (next: InvoiceDto) => void;
  /** Read-only mode: hides the record form and delete actions (PAID invoices). */
  readOnly?: boolean;
}) {
  const [amountPence, setAmountPence] = useState<number | null>(null);
  const [method, setMethod] = useState<string>("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [notes, setNotes] = useState("");
  const [receivedAt, setReceivedAt] = useState(new Date().toISOString().slice(0, 16));
  const [chequeNumber, setChequeNumber] = useState("");
  const [chequeDate, setChequeDate] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const outstanding = invoice.outstandingPence;
  const fullyCovered = (amountPence ?? 0) >= outstanding;
  const isCheque = method === "CHEQUE";

  async function addPayment() {
    setSaving(true);
    setError(null);
    try {
      const data = await clientApi<{ invoice: InvoiceDto }>(`/api/invoices/${invoice.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountPence,
          method: method as (typeof PAYMENT_METHODS)[number],
          reference: reference || undefined,
          notes: notes || undefined,
          receivedAt: receivedAt || undefined,
          chequeNumber: isCheque ? (chequeNumber || undefined) : undefined,
          chequeDate: isCheque ? (chequeDate || undefined) : undefined,
        }),
      });
      onUpdated(data.invoice ?? invoice);
      setAmountPence(null);
      setReference("");
      setNotes("");
      setChequeNumber("");
    } catch (e) {
      setError(errorMessage(e, "Could not record payment"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className={readOnly && invoice.status === "PAID" ? "border-emerald-200 bg-emerald-50/40 p-4 sm:p-6" : "p-4 sm:p-6"}>
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800 dark:text-zinc-200">
        <Banknote className={readOnly && invoice.status === "PAID" ? "size-4 text-emerald-700 dark:text-emerald-400" : "size-4 text-primary-600"} aria-hidden /> Payments
      </h2>
      {invoice.status === "PAID" ? (
        <p className="mt-2 flex items-center gap-1.5 rounded-lg bg-emerald-100/80 px-3 py-2 text-sm font-medium text-emerald-800">
          <CheckCircle2 className="size-4 shrink-0" aria-hidden />
          Paid in full{invoice.paidAt ? ` on ${formatDate(invoice.paidAt)}` : ""} — {formatPenceAsGBP(invoice.paidPence)}
        </p>
      ) : (
        <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
          {invoice.outstandingPence > 0
            ? `${formatPenceAsGBP(invoice.outstandingPence)} still outstanding — a payment of ${fullyCovered ? "or exceeding " : ""}${formatPenceAsGBP(invoice.outstandingPence)} marks it fully paid.`
            : "Fully paid."}
        </p>
      )}

      {error ? (
        <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      ) : null}

      {!readOnly ? (
        <>
          <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-[140px_180px_1fr]">
            <Field label="Amount">
              <MoneyInput aria-label="Payment amount" valuePence={amountPence} onChange={(p) => setAmountPence(p)} />
            </Field>
            <Field label="Method">
              <Select value={method} onChange={(e) => setMethod(e.target.value)} aria-label="Payment method">
                {PAYMENT_METHODS.map((m) => (
                  <option key={m} value={m}>
                    {m.replaceAll("_", " ").toLowerCase().replace(/^\w/, (c) => c.toUpperCase())}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Reference (optional)">
              <Input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="e.g. BACS ref" />
            </Field>
            <Field label="Notes (optional)">
              <Input value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="e.g. client query" />
            </Field>
          </div>

          {isCheque ? (
            <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <Field label="Cheque number (optional)">
                <Input value={chequeNumber} onChange={(e) => setChequeNumber(e.target.value)} placeholder="e.g. 1234" />
              </Field>
              <Field label="Cheque date">
                <Input type="date" value={chequeDate} onChange={(e) => setChequeDate(e.target.value)} />
              </Field>
            </div>
          ) : null}

          <div className="mt-3 flex flex-wrap items-end gap-3">
            <Field label="Received at">
              <Input type="datetime-local" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} aria-label="Payment received at" />
            </Field>
            <Button onClick={() => void addPayment()} loading={saving} loadingLabel="Recording…" icon={<Plus className="size-4" aria-hidden />} disabled={!amountPence}>
              Record payment
            </Button>
          </div>
        </>
      ) : null}

      <div className={readOnly ? "mt-2" : "mt-4"}>
        {invoice.payments.length === 0 ? (
          <EmptyState icon={<Banknote className="size-6" />} title="No payments recorded" description={readOnly ? "No payment rows exist for this invoice." : "Record the first payment above."} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {invoice.payments.map((p) => (
              <PaymentRow key={p.id} payment={p} invoice={invoice} onUpdated={onUpdated} readOnly={readOnly} />
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

function PaymentRow({
  payment,
  invoice,
  onUpdated,
  readOnly,
}: {
  payment: InvoiceDto["payments"][number];
  invoice: InvoiceDto;
  onUpdated: (next: InvoiceDto) => void;
  readOnly?: boolean;
}) {
  const confirmAction = useConfirm();
  const [removing, setRemoving] = useState(false);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isCreditNoteAllocation = payment.method === "credit-note";
  const isChequeOrCard = payment.method === "CHEQUE" || payment.method === "CARD";

  async function remove() {
    if (isCreditNoteAllocation) {
      if (!await confirmAction({ title: "Remove allocation?", message: "Remove this credit note allocation? The invoice outstanding will increase.", variant: "danger", confirmLabel: "Remove" })) return;
    } else {
      if (!await confirmAction({ title: "Delete payment?", message: "Delete this payment? The invoice total will be recalculated.", variant: "danger", confirmLabel: "Delete" })) return;
    }
    setRemoving(true);
    setError(null);
    try {
      const endpoint = isCreditNoteAllocation
        ? `/api/invoices/${invoice.id}/payments/unallocate`
        : `/api/invoices/${invoice.id}/payments`;
      const data = await clientApi<{ invoice: InvoiceDto }>(endpoint, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId: payment.id }),
      });
      onUpdated(data.invoice ?? invoice);
    } catch (e) {
      setError(errorMessage(e, isCreditNoteAllocation ? "Could not remove allocation" : "Could not delete payment"));
    } finally {
      setRemoving(false);
    }
  }

  async function bounce() {
    if (!await confirmAction({
      title: "Mark as bounced?",
      message: `This will reverse ${formatPenceAsGBP(Number(payment.amountPence))} from the invoice total. The invoice status will be recalculated (may revert from PAID). HMRC requires a VAT adjustment for dishonoured cheques.`,
      variant: "danger",
      confirmLabel: "Mark bounced",
    })) return;
    setActionBusy(true);
    setError(null);
    try {
      const data = await clientApi<{ invoice: InvoiceDto }>(`/api/invoices/${invoice.id}/payments/${payment.id}/bounce`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      onUpdated(data.invoice ?? invoice);
    } catch (e) {
      setError(errorMessage(e, "Could not mark as bounced"));
    } finally {
      setActionBusy(false);
    }
  }

  async function clear() {
    setActionBusy(true);
    setError(null);
    try {
      const data = await clientApi<{ invoice: InvoiceDto }>(`/api/invoices/${invoice.id}/payments/${payment.id}/clear`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({}),
      });
      onUpdated(data.invoice ?? invoice);
    } catch (e) {
      setError(errorMessage(e, "Could not mark as cleared"));
    } finally {
      setActionBusy(false);
    }
  }

  const clientLabel = invoice.client
    ? invoice.client.companyName
      ? `${invoice.client.name} — ${invoice.client.companyName}`
      : invoice.client.name
    : null;

  const effectiveStatus = payment.status ?? "CLEARED";

  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        {clientLabel ? <p className="text-xs font-medium text-slate-600 truncate">{clientLabel}</p> : null}
        <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">
          {formatPenceAsGBP(Number(payment.amountPence))}
          {isCreditNoteAllocation ? (
            <span className="ml-2 text-xs font-normal text-emerald-700 dark:text-emerald-400">credit note allocation</span>
          ) : payment.method ? (
            <span className="ml-2 text-xs font-normal text-slate-500 dark:text-zinc-400">via {payment.method.replaceAll("_", " ").toLowerCase()}</span>
          ) : null}
          {statusBadge(payment.status)}
        </p>
        <p className="truncate text-xs text-slate-500 dark:text-zinc-400">{formatDateTime(payment.receivedAt)}</p>
        {payment.reference ? <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">Ref: {payment.reference}</p> : null}
        {payment.notes ? <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">Note: {payment.notes}</p> : null}
        {payment.chequeNumber ? <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">Cheque #{payment.chequeNumber}</p> : null}
        {payment.chequeDate ? <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400">Cheque date: {formatDate(payment.chequeDate)}</p> : null}
        {payment.bounceReason ? <p className="mt-0.5 text-xs text-red-600 dark:text-red-400">Bounce reason: {payment.bounceReason}</p> : null}
        {payment.paymentRef ? <p className="mt-0.5 text-xs font-medium text-slate-600">{payment.paymentRef}</p> : null}
        {error ? <p className="text-xs text-red-600 dark:text-red-400">{error}</p> : null}
      </div>
      {readOnly ? null : (
        <div className="flex shrink-0 items-center gap-1">
          {/* Bounce / clear buttons for cheque/card payments */}
          {isChequeOrCard && !isCreditNoteAllocation && effectiveStatus !== "BOUNCED" ? (
            <button
              type="button"
              onClick={() => void bounce()}
              disabled={actionBusy}
              className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs text-slate-500 dark:text-zinc-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              title="Mark as bounced (dishonoured)"
            >
              <AlertTriangle className="size-3.5" aria-hidden /> Bounce
            </button>
          ) : null}
          {isChequeOrCard && effectiveStatus === "BOUNCED" ? (
            <button
              type="button"
              onClick={() => void clear()}
              disabled={actionBusy}
              className="flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-xs text-slate-500 dark:text-zinc-400 hover:bg-emerald-50 hover:text-emerald-600 disabled:opacity-50"
              title="Reinstate as cleared"
            >
              <RotateCcw className="size-3.5" aria-hidden /> Reinstate
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void remove()}
            disabled={removing}
            className="flex size-9 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
            aria-label={isCreditNoteAllocation ? "Remove credit note allocation" : "Delete payment"}
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      )}
    </li>
  );
}
