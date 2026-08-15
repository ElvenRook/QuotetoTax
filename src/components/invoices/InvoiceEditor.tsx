"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Send, Save, Ban, Trash2, Plus, Download } from "lucide-react";
import { Card, Spinner, InvoiceStatusBadge, INVOICE_STATUS_LABELS } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Textarea, Select, MoneyInput, PercentInput } from "@/components/ui/inputs";
import { ClientPicker, type PickableClient } from "@/components/quote/ClientPicker";
import { PaymentsPanel } from "./PaymentsPanel";
import { InvoiceEmailPanel } from "./InvoiceEmailPanel";
import { InvoiceInterestPanel } from "./InvoiceInterestPanel";
import { mulQtyPrice, mulBp, formatPenceAsGBP, formatBpAsPercent } from "@/lib/money";
import { toISODate } from "@/lib/format";
import { cn } from "@/lib/cn";
import type { InvoiceDto } from "@/server/invoices";
import type { InvoiceStatus } from "@prisma/client";

interface DraftLine {
  id?: string;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  vatRateBp: number;
  isAiSuggested?: boolean;
  isConfirmed?: boolean;
}

const canVoid: InvoiceStatus[] = ["DRAFT", "SENT", "PARTIAL", "OVERDUE"];

export function InvoiceEditor({ invoiceId }: { invoiceId: string }) {
  const [invoice, setInvoice] = useState<InvoiceDto | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/invoices/${invoiceId}`);
      const body = (await res.json()) as { ok?: boolean; error?: string; data?: { invoice: InvoiceDto } };
      if (!res.ok || !body.ok) throw new Error(body?.error ?? "Failed to load invoice");
      setInvoice(body.data?.invoice ?? null);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load invoice");
    }
  }, [invoiceId]);

  useEffect(() => {
    void load();
  }, [load]);

  if (error) {
    return (
      <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
        {error}
      </p>
    );
  }

  if (!invoice) {
    return (
      <div className="flex justify-center py-16">
        <Spinner />
      </div>
    );
  }

  const pendingAi = invoice.lineItems.some((li) => li.isAiSuggested && !li.isConfirmed);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div>
            <h1 className="text-xl font-semibold text-slate-900 sm:text-2xl">{invoice.title || invoice.invoiceNumber}</h1>
            <p className="mt-1 text-sm text-slate-500">
              {invoice.invoiceNumber} · {INVOICE_STATUS_LABELS[invoice.status]} · Revision {invoice.revision}
              {invoice.sourceQuotation ? ` · from ${invoice.sourceQuotation.quoteNumber}` : ""}
            </p>
          </div>
          <InvoiceStatusBadge status={invoice.status} />
        </div>
        {pendingAi ? (
          <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700">
            AI-suggested line items are excluded from the total until reviewed.
          </p>
        ) : null}
      </div>

      {invoice.status === "DRAFT" ? (
        <DraftEditor
          invoice={invoice}
          onUpdated={(next) => setInvoice(next)}
          onError={setError}
          onVoided={() => void load()}
        />
      ) : (
        <SentView invoice={invoice} onUpdated={(next) => setInvoice(next)} onVoided={() => void load()} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Draft editing
// ---------------------------------------------------------------------------

function DraftEditor({
  invoice,
  onUpdated,
  onError,
  onVoided,
}: {
  invoice: InvoiceDto;
  onUpdated: (next: InvoiceDto) => void;
  onError: (msg: string | null) => void;
  onVoided: () => void;
}) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [issuedAt, setIssuedAt] = useState(toISODate(new Date()));

  const [title, setTitle] = useState(invoice.title);
  const [description, setDescription] = useState(invoice.description);
  const [vatRateBp, setVatRateBp] = useState(invoice.vatRateBp);
  const [paymentDueDays, setPaymentDueDays] = useState(invoice.paymentDueDays);
  const [clientIsBusiness, setClientIsBusiness] = useState(invoice.clientIsBusiness);
  const [isCisReverseCharge, setIsCisReverseCharge] = useState(invoice.isCisReverseCharge);
  const [client, setClient] = useState<PickableClient | null>(
    invoice.client ? { id: invoice.client.id, name: invoice.client.name, companyName: invoice.client.companyName, email: invoice.client.email } : null,
  );
  const [lines, setLines] = useState<DraftLine[]>(
    invoice.lineItems.map((li) => ({
      id: li.id,
      description: li.description,
      quantity: li.quantity,
      unit: li.unit,
      unitCostPence: li.unitCostPence,
      labourHours: li.labourHours,
      labourRatePencePerHour: li.labourRatePencePerHour,
      vatRateBp: li.vatRateBp,
      isAiSuggested: li.isAiSuggested,
      isConfirmed: li.isConfirmed,
    })),
  );

  const totals = useMemo(() => {
    let net = 0;
    let vat = 0;
    for (const li of lines) {
      if (li.isAiSuggested && !li.isConfirmed) continue;
      const sub = mulQtyPrice(li.quantity, li.unitCostPence ?? 0);
      net += sub;
      vat += mulBp(sub, li.vatRateBp);
    }
    if (isCisReverseCharge) vat = 0;
    return { net, vat, grand: net + vat };
  }, [lines, isCisReverseCharge]);

  function changeVatRate(bp: number) {
    setVatRateBp(bp);
    // The invoice-level rate is the default: apply it to every line so the
    // server's per-line VAT computation and this preview agree.
    setLines((prev) => prev.map((l) => ({ ...l, vatRateBp: bp })));
  }

  function updateLine(idx: number, patch: Partial<DraftLine>) {
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  function addLine() {
    setLines((prev) => [...prev, { description: "", quantity: 1, unit: "", unitCostPence: null, labourHours: null, labourRatePencePerHour: null, vatRateBp, isConfirmed: true }]);
  }

  function removeLine(idx: number) {
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  async function save(): Promise<InvoiceDto | null> {
    setSaving(true);
    onError(null);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          vatRateBp,
          paymentDueDays: Number(paymentDueDays) || 30,
          clientIsBusiness,
          isCisReverseCharge,
          clientId: client?.id ?? null,
          lineItems: lines.map((l) => ({
            description: l.description,
            quantity: l.quantity,
            unit: l.unit,
            unitCostPence: l.unitCostPence ?? null,
            labourHours: l.labourHours ?? null,
            labourRatePencePerHour: l.labourRatePencePerHour ?? null,
            vatRateBp: l.vatRateBp,
            isManual: !l.isAiSuggested,
            isAiSuggested: l.isAiSuggested ?? false,
            isConfirmed: l.isConfirmed ?? true,
          })),
        }),
      });
      const body = (await res.json()) as { ok?: boolean; error?: string; data?: { invoice: InvoiceDto } };
      if (!res.ok || !body.ok) throw new Error(body?.error ?? "Could not save invoice");
      const updated = body.data?.invoice ?? invoice;
      onUpdated(updated);
      return updated;
    } catch (e) {
      onError(e instanceof Error ? e.message : "Could not save invoice");
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function send() {
    if (!window.confirm("Send this invoice? It sets the issue date (tax point), due date and status, and is locked afterwards.")) return;
    setSending(true);
    onError(null);
    try {
      // Persist any in-progress edits first — otherwise unsaved changes would be
      // silently lost once the invoice is locked as SENT.
      const saved = await save();
      if (!saved) return;
      const res = await fetch(`/api/invoices/${saved.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SENT", issuedAt }),
      });
      const body = (await res.json()) as { ok?: boolean; error?: string; data?: { invoice: InvoiceDto } };
      if (!res.ok || !body.ok) throw new Error(body?.error ?? "Could not send invoice");
      onUpdated(body.data?.invoice ?? saved);
      router.refresh();
    } catch (e) {
      onError(e instanceof Error ? e.message : "Could not send invoice");
    } finally {
      setSending(false);
    }
  }

  async function draftAiLines() {
    if (!invoice.sourceQuotationId) {
      onError("This invoice has no source quotation — attach line items manually.");
      return;
    }
    setAiBusy(true);
    onError(null);
    try {
      const res = await fetch("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "draftInvoice", quotationId: invoice.sourceQuotationId, input: { vatRateBp } }),
      });
      const body = (await res.json()) as { ok?: boolean; error?: string; data?: { output?: { lineItems?: DraftLine[] } } };
      if (!res.ok || !body.ok) throw new Error(body?.error ?? "AI could not draft line items");
      const items = body.data?.output?.lineItems ?? [];
      if (items.length === 0) {
        onError("AI returned no line items. Try again.");
        return;
      }
      setLines(items.map((li) => ({ ...li, vatRateBp: li.vatRateBp ?? vatRateBp, isAiSuggested: true, isConfirmed: false })));
    } catch (e) {
      onError(e instanceof Error ? e.message : "AI could not draft line items");
    } finally {
      setAiBusy(false);
    }
  }

  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <Card className="p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Client" className="sm:col-span-2">
              <ClientPicker value={client} onSelect={setClient} onClear={() => setClient(null)} />
            </Field>
            <Field label="Title">
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Invoice title" />
            </Field>
            <Field label="Payment due (days)">
              <Input inputMode="numeric" value={String(paymentDueDays)} onChange={(e) => setPaymentDueDays(Number(e.target.value))} />
            </Field>
            <Field label="Client type">
              <Select value={clientIsBusiness ? "business" : "consumer"} onChange={(e) => setClientIsBusiness(e.target.value === "business")}>
                <option value="business">Business (B2B)</option>
                <option value="consumer">Consumer (B2C)</option>
              </Select>
            </Field>
            <Field label="VAT rate (%)">
              <PercentInput valueBp={vatRateBp} onChange={(bp) => changeVatRate(bp ?? 2000)} />
            </Field>
            <Field label="CIS reverse charge" className="sm:col-span-2">
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input type="checkbox" checked={isCisReverseCharge} onChange={(e) => setIsCisReverseCharge(e.target.checked)} className="mt-1 size-4" />
                <span>
                  CIS subcontractor — reverse charge (VAT Act 1994 Section 55A). No VAT charged; the customer self-accounts for it.
                </span>
              </label>
            </Field>
            <Field label="Description" className="sm:col-span-2">
              <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional note for the invoice" />
            </Field>
          </div>
        </Card>

        <Card className="p-4 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-slate-800">Line items</h2>
            {invoice.sourceQuotationId ? (
              <Button type="button" variant="secondary" size="sm" loading={aiBusy} loadingLabel="Drafting…" onClick={() => void draftAiLines()} icon={<Sparkles className="size-4" aria-hidden />}>
                AI: draft from quotation
              </Button>
            ) : null}
          </div>

          <div className="mt-4 space-y-3">
            {lines.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
                No line items yet — add one below.
              </p>
            ) : (
              lines.map((li, i) => {
                const sub = mulQtyPrice(li.quantity, li.unitCostPence ?? 0);
                return (
                  <div key={i} className={cn("rounded-lg border p-3", li.isAiSuggested && !li.isConfirmed ? "border-amber-300 bg-amber-50/50" : "border-slate-200")}>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-[1fr_90px_90px_140px_100px_auto]">
                      <Input aria-label="Description" placeholder="Description" value={li.description} onChange={(e) => updateLine(i, { description: e.target.value })} />
                      <Input aria-label="Quantity" inputMode="decimal" value={String(li.quantity)} onChange={(e) => updateLine(i, { quantity: Number(e.target.value) || 0 })} />
                      <Input aria-label="Unit" placeholder="Unit" value={li.unit} onChange={(e) => updateLine(i, { unit: e.target.value })} />
                      <MoneyInput aria-label="Unit price (excl. VAT)" valuePence={li.unitCostPence} onChange={(pence) => updateLine(i, { unitCostPence: pence })} />
                      <PercentInput aria-label="VAT rate" valueBp={li.vatRateBp} onChange={(bp) => updateLine(i, { vatRateBp: bp ?? vatRateBp })} />
                      <button type="button" onClick={() => removeLine(i)} className="flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-red-50 hover:text-red-600" aria-label="Remove line item">
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                      <span>Net: {formatPenceAsGBP(sub)}</span>
                      {li.isAiSuggested && !li.isConfirmed ? (
                        <button type="button" onClick={() => updateLine(i, { isConfirmed: true })} className="rounded-full bg-amber-100 px-2.5 py-1 font-medium text-amber-800 hover:bg-amber-200">
                          Mark as reviewed
                        </button>
                      ) : null}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="mt-4">
            <Button type="button" variant="secondary" size="md" onClick={addLine} icon={<Plus className="size-4" aria-hidden />}>
              Add line item
            </Button>
          </div>
        </Card>
      </div>

      <div className="space-y-6">
        <Card className="p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-slate-800">Totals</h2>
          <div className="mt-3 space-y-1.5 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Net</span>
              <span className="font-medium text-slate-900">{formatPenceAsGBP(totals.net)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>VAT ({formatBpAsPercent(vatRateBp)}){isCisReverseCharge ? " — reverse charge" : ""}</span>
              <span className="font-medium text-slate-900">{isCisReverseCharge ? "£0.00" : formatPenceAsGBP(totals.vat)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold text-slate-900">
              <span>Total</span>
              <span>{formatPenceAsGBP(totals.grand)}</span>
            </div>
          </div>
        </Card>

        <Card className="p-4 sm:p-5">
          <h2 className="text-sm font-semibold text-slate-800">Send</h2>
          <p className="mt-1 text-xs text-slate-500">Issue date (tax point):</p>
          <Input type="date" className="mt-2" value={issuedAt} onChange={(e) => setIssuedAt(e.target.value)} aria-label="Issue date" />
          <div className="mt-3 flex flex-col gap-2">
            <Button type="button" onClick={() => void save()} loading={saving} loadingLabel="Saving…" icon={<Save className="size-4" aria-hidden />} fullWidth>
              Save draft
            </Button>
            <Button type="button" variant="secondary" onClick={() => window.open(`/api/invoices/${invoice.id}/pdf`, "_blank")} icon={<Download className="size-4" aria-hidden />} fullWidth>
              Download PDF
            </Button>
            <Button type="button" variant="secondary" onClick={() => void send()} loading={sending} loadingLabel="Sending…" icon={<Send className="size-4" aria-hidden />} fullWidth>
              Send invoice
            </Button>
            <VoidButton invoice={invoice} onDone={onVoided} />
          </div>
        </Card>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Sent / paid / overdue view
// ---------------------------------------------------------------------------

function SentView({
  invoice,
  onUpdated,
  onVoided,
}: {
  invoice: InvoiceDto;
  onUpdated: (next: InvoiceDto) => void;
  onVoided: () => void;
}) {
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <Card className="p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Client</p>
              <p className="mt-1 text-sm text-slate-900">
                {invoice.client ? invoice.client.companyName || invoice.client.name : "No client"}
                {invoice.clientIsBusiness ? " (B2B)" : " (B2C)"}
              </p>
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Issued / due</p>
              <p className="mt-1 text-sm text-slate-900">
                {invoice.issuedAt ?? "—"} → {invoice.dueAt ?? "—"}
              </p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Description</p>
              <p className="mt-1 text-sm text-slate-600">{invoice.description || "—"}</p>
            </div>
          </div>
        </Card>

        <Card className="p-4 sm:p-6">
          <h2 className="text-sm font-semibold text-slate-800">Line items</h2>
          <div className="mt-3 divide-y divide-slate-100">
            {invoice.lineItems.length === 0 ? (
              <p className="py-4 text-sm text-slate-500">No line items.</p>
            ) : (
              invoice.lineItems.map((li) => (
                <div key={li.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-800">{li.description || "—"}</p>
                    <p className="text-xs text-slate-500">
                      {li.quantity} × {formatPenceAsGBP(li.unitCostPence ?? 0)}
                      {li.unit ? ` ${li.unit}` : ""}
                    </p>
                  </div>
                  <span className="text-sm font-medium text-slate-900">{formatPenceAsGBP(li.subtotalPence)}</span>
                </div>
              ))
            )}
          </div>
          <div className="mt-3 space-y-1.5 border-t border-slate-100 pt-3 text-sm">
            <div className="flex justify-between text-slate-600">
              <span>Net</span>
              <span>{formatPenceAsGBP(invoice.netSubtotalPence)}</span>
            </div>
            <div className="flex justify-between text-slate-600">
              <span>VAT ({formatBpAsPercent(invoice.vatRateBp)}){invoice.isCisReverseCharge ? " — reverse charge" : ""}</span>
              <span>{invoice.isCisReverseCharge ? "£0.00" : formatPenceAsGBP(invoice.vatAmountPence)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 font-semibold text-slate-900">
              <span>Total</span>
              <span>{formatPenceAsGBP(invoice.grandTotalPence)}</span>
            </div>
            {invoice.payments.length > 0 ? (
              <div className="flex justify-between text-slate-600">
                <span>Paid</span>
                <span>{formatPenceAsGBP(invoice.paidPence)}</span>
              </div>
            ) : null}
            {invoice.outstandingPence > 0 ? (
              <div className="flex justify-between font-semibold text-red-600">
                <span>Outstanding</span>
                <span>{formatPenceAsGBP(invoice.outstandingPence)}</span>
              </div>
            ) : null}
          </div>
        </Card>

        {invoice.status !== "PAID" && invoice.status !== "VOID" ? (
          <PaymentsPanel invoice={invoice} onUpdated={onUpdated} />
        ) : null}
      </div>

      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-3">
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Total</p>
            <p className="mt-1 text-lg font-bold text-slate-900">{formatPenceAsGBP(invoice.grandTotalPence)}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500">Outstanding</p>
            <p className="mt-1 text-lg font-bold text-red-600">{formatPenceAsGBP(invoice.outstandingPence)}</p>
          </div>
        </div>

        {invoice.status === "OVERDUE" && invoice.clientIsBusiness ? (
          <InvoiceInterestPanel invoice={invoice} />
        ) : null}

        <Button type="button" variant="secondary" onClick={() => window.open(`/api/invoices/${invoice.id}/pdf`, "_blank")} icon={<Download className="size-4" aria-hidden />} fullWidth>
          Download PDF
        </Button>

        {invoice.status !== "PAID" && invoice.status !== "VOID" ? (
          <InvoiceEmailPanel invoice={invoice} />
        ) : null}

        {canVoid.includes(invoice.status) ? (
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <VoidButton invoice={invoice} onDone={onVoided} />
          </div>
        ) : null}
      </div>
    </div>
  );
}

function VoidButton({ invoice, onDone }: { invoice: InvoiceDto; onDone?: () => void }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function voidIt() {
    const reason = window.prompt("Why is this invoice being voided? (kept on record)");
    if (reason === null) return;
    if (!window.confirm("Void this invoice? It stays on record for HMRC but can no longer be paid.")) return;
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/invoices/${invoice.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "VOID", voidReason: reason || undefined }),
      });
      const body = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !body.ok) throw new Error(body?.error ?? "Could not void invoice");
      router.refresh();
      onDone?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not void invoice");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <Button type="button" variant="danger" size="md" loading={busy} loadingLabel="Voiding…" icon={<Ban className="size-4" aria-hidden />} fullWidth onClick={() => void voidIt()}>
        Void invoice
      </Button>
      {error ? <p className="mt-2 text-xs text-red-600">{error}</p> : null}
    </div>
  );
}