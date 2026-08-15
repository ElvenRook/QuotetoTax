"use client";

import { useState } from "react";
import { Banknote, Plus, Trash2 } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Select, MoneyInput } from "@/components/ui/inputs";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDateTime } from "@/lib/format";
import type { InvoiceDto } from "@/server/invoices";

const PAYMENT_METHODS = ["BANK_TRANSFER", "CARD", "CHEQUE", "CASH", "STANDING_ORDER", "OTHER"] as const;

export function PaymentsPanel({
  invoice,
  onUpdated,
}: {
  invoice: InvoiceDto;
  onUpdated: (next: InvoiceDto) => void;
}) {
  const [amountPence, setAmountPence] = useState<number | null>(null);
  const [method, setMethod] = useState<string>("BANK_TRANSFER");
  const [reference, setReference] = useState("");
  const [receivedAt, setReceivedAt] = useState(new Date().toISOString().slice(0, 16));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const outstanding = invoice.outstandingPence;
  const fullyCovered = (amountPence ?? 0) >= outstanding;

  async function addPayment() {
    setSaving(true);
    setError(null);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/payments`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountPence,
          method: method as (typeof PAYMENT_METHODS)[number],
          reference: reference || undefined,
          receivedAt: receivedAt || undefined,
        }),
      });
      const body = (await res.json()) as { ok?: boolean; error?: string; data?: { invoice: InvoiceDto } };
      if (!res.ok || !body.ok) throw new Error(body?.error ?? "Could not record payment");
      onUpdated(body.data?.invoice ?? invoice);
      setAmountPence(null);
      setReference("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not record payment");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card className="p-4 sm:p-6">
      <h2 className="flex items-center gap-2 text-sm font-semibold text-slate-800">
        <Banknote className="size-4 text-primary-600" aria-hidden /> Payments
      </h2>
      <p className="mt-1 text-xs text-slate-500">
        {outstanding > 0
          ? `${formatPenceAsGBP(outstanding)} still outstanding — a payment of ${fullyCovered ? "or exceeding " : ""}${formatPenceAsGBP(outstanding)} marks it fully paid.`
          : "Fully paid."}
      </p>

      {error ? (
        <p className="mt-2 rounded-md bg-red-50 px-3 py-2 text-xs text-red-700">{error}</p>
      ) : null}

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
      </div>
      <div className="mt-3 flex flex-wrap items-end gap-3">
        <Field label="Received at">
          <Input type="datetime-local" value={receivedAt} onChange={(e) => setReceivedAt(e.target.value)} aria-label="Payment received at" />
        </Field>
        <Button onClick={() => void addPayment()} loading={saving} loadingLabel="Recording…" icon={<Plus className="size-4" aria-hidden />} disabled={!amountPence}>
          Record payment
        </Button>
      </div>

      <div className="mt-4">
        {invoice.payments.length === 0 ? (
          <EmptyState icon={<Banknote className="size-6" />} title="No payments recorded" description="Record the first payment above." />
        ) : (
          <ul className="divide-y divide-slate-100">
            {invoice.payments.map((p) => (
              <PaymentRow key={p.id} payment={p} invoice={invoice} onUpdated={onUpdated} />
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
}: {
  payment: InvoiceDto["payments"][number];
  invoice: InvoiceDto;
  onUpdated: (next: InvoiceDto) => void;
}) {
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function remove() {
    if (!window.confirm("Delete this payment? The invoice total will be recalculated.")) return;
    setRemoving(true);
    setError(null);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/payments`, {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId: payment.id }),
      });
      const body = (await res.json()) as { ok?: boolean; error?: string; data?: { invoice: InvoiceDto } };
      if (!res.ok || !body.ok) throw new Error(body?.error ?? "Could not delete payment");
      onUpdated(body.data?.invoice ?? invoice);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not delete payment");
    } finally {
      setRemoving(false);
    }
  }

  return (
    <li className="flex items-center justify-between gap-3 py-2.5">
      <div className="min-w-0">
        <p className="text-sm font-medium text-slate-800">
          {formatPenceAsGBP(Number(payment.amountPence))}
          {payment.method ? <span className="ml-2 text-xs font-normal text-slate-500">via {payment.method.replaceAll("_", " ").toLowerCase()}</span> : null}
        </p>
        <p className="truncate text-xs text-slate-500">
          {formatDateTime(payment.receivedAt)}
          {payment.reference ? ` · ${payment.reference}` : ""}
        </p>
        {error ? <p className="text-xs text-red-600">{error}</p> : null}
      </div>
      <button
        type="button"
        onClick={() => void remove()}
        disabled={removing}
        className="flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
        aria-label="Delete payment"
      >
        <Trash2 className="size-4" aria-hidden />
      </button>
    </li>
  );
}