"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Sparkles, Send, Save, Ban, Trash2, Plus, Download, PencilLine } from "lucide-react";
import { Card, Spinner, InvoiceStatusBadge, INVOICE_STATUS_LABELS } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Textarea, Select, MoneyInput, PercentInput } from "@/components/ui/inputs";
import { ClientPicker, type PickableClient } from "@/components/quote/ClientPicker";
import { AiReviewBanner } from "@/components/ui/AiReviewBanner";
import { RevisionHistory } from "@/components/ui/RevisionHistory";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { usePrompt } from "@/components/ui/PromptDialog";
import { PaymentsPanel } from "./PaymentsPanel";
import { InvoiceEmailPanel, ChaserButton } from "./InvoiceEmailPanel";
import { InvoiceInterestPanel } from "./InvoiceInterestPanel";
import { ReminderHistory } from "./ReminderPanel";
import { CisDeductionForm } from "./CisDeductionForm";
import { mulQtyPrice, mulBp, formatPenceAsGBP, formatBpAsPercent } from "@/lib/money";
import { toISODate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import type { InvoiceDto } from "@/server/invoices";
import type { InvoiceStatus } from "@prisma/client";
import type { InvoiceDraftLine } from "@/lib/draft-line";

type DraftLine = InvoiceDraftLine;

const canVoid: InvoiceStatus[] = ["DRAFT", "SENT", "PARTIAL", "OVERDUE"];
const canRevise: InvoiceStatus[] = ["SENT", "PARTIAL", "OVERDUE"];

// ---------------------------------------------------------------------------
// Bill-to (client name + address, incl. postcode)
// ---------------------------------------------------------------------------

interface BillTo {
  name: string | null;
  companyName: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  county: string | null;
  postcode: string | null;
  phone: string | null;
  email: string | null;
}

/** Snapshot wins (immutable, taken at creation from the quotation's client
 *  with the quotation's site-address fallback); the live client record fills
 *  gaps for legacy invoices created before snapshots existed. Mirrors
 *  src/server/pdf.tsx so the screen shows what the PDF prints. */
function billToFromInvoice(invoice: InvoiceDto): BillTo {
  return {
    name: invoice.billToName ?? invoice.client?.name ?? null,
    companyName: invoice.billToCompanyName ?? invoice.client?.companyName ?? null,
    addressLine1: invoice.billToAddressLine1 ?? invoice.client?.addressLine1 ?? null,
    addressLine2: invoice.billToAddressLine2 ?? invoice.client?.addressLine2 ?? null,
    city: invoice.billToCity ?? invoice.client?.city ?? null,
    county: invoice.billToCounty ?? invoice.client?.county ?? null,
    postcode: invoice.billToPostcode ?? invoice.client?.postcode ?? null,
    phone: invoice.billToPhone ?? invoice.client?.phone ?? null,
    email: invoice.billToEmail ?? invoice.client?.email ?? null,
  };
}

/** Draft preview: the picked client's own address wins (that is what gets
 *  snapshotted on save); the existing snapshot fills any gaps (e.g. the
 *  quotation's site address used at creation). */
function billToPreview(picked: PickableClient | null, invoice: InvoiceDto): BillTo {
  const base = billToFromInvoice(invoice);
  return {
    name: picked?.name ?? base.name,
    companyName: picked?.companyName ?? base.companyName,
    addressLine1: picked?.addressLine1 ?? base.addressLine1,
    addressLine2: picked?.addressLine2 ?? base.addressLine2,
    city: picked?.city ?? base.city,
    county: picked?.county ?? base.county,
    postcode: picked?.postcode ?? base.postcode,
    phone: picked?.phone ?? base.phone,
    email: picked?.email ?? base.email,
  };
}

function BillToAddress({ billTo, emptyLabel }: { billTo: BillTo; emptyLabel: string }) {
  const lines = [
    billTo.companyName,
    billTo.name,
    billTo.addressLine1,
    billTo.addressLine2,
    [billTo.city, billTo.county].filter(Boolean).join(", ") || null,
    billTo.postcode,
    billTo.phone,
    billTo.email,
  ].filter((l): l is string => Boolean(l));

  if (lines.length === 0) {
    return <p className="mt-1 text-sm text-slate-500">{emptyLabel}</p>;
  }
  return (
    <div className="mt-1 text-sm">
      {lines.map((l, i) => (
        <p key={i} className={i === 0 ? "font-medium text-slate-900" : "text-slate-700"}>
          {l}
        </p>
      ))}
    </div>
  );
}

export function InvoiceEditor({ invoiceId }: { invoiceId: string }) {
  const { data: invoice, error, setData: setInvoice, refetch } = useAsyncData<InvoiceDto>(
    (signal) => clientApi<{ invoice: InvoiceDto }>(`/api/invoices/${invoiceId}`, { signal }).then((d) => d.invoice ?? null),
    [invoiceId],
    { errorFallback: "Failed to load invoice" },
  );
  useRefreshOnFocus(refetch);
  const [revising, setRevising] = useState(false);
  const [_actionError, setActionError] = useState<string | null>(null);

  if (error) {
    return (
      <div className="rounded-lg bg-red-50 px-4 py-8 text-center">
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
        <Button
          type="button"
          variant="secondary"
          size="md"
          className="mt-3"
          onClick={() => refetch()}
        >
          Try again
        </Button>
      </div>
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
        <div className="flex flex-col items-end gap-2">
          <RevisionHistory endpoint={`/api/invoices/${invoice.id}/revisions`} />
          {pendingAi ? (
            <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs font-medium text-amber-700">
              AI-suggested line items are excluded from the total until reviewed.
            </p>
          ) : null}
        </div>
      </div>

      {invoice.status === "DRAFT" ? (
        <DraftEditor
          invoice={invoice}
          onUpdated={(next) => setInvoice(next)}
          onError={setActionError}
          onVoided={refetch}
        />
      ) : revising ? (
        <DraftEditor
          invoice={invoice}
          mode="revise"
          onUpdated={(next) => setInvoice(next)}
          onError={setActionError}
          onVoided={refetch}
          onExit={() => setRevising(false)}
        />
      ) : (
        <SentView
          invoice={invoice}
          onUpdated={(next) => setInvoice(next)}
          onVoided={refetch}
          onRevise={() => setRevising(true)}
        />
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
  mode = "draft",
  onExit,
}: {
  invoice: InvoiceDto;
  onUpdated: (next: InvoiceDto) => void;
  onError: (msg: string | null) => void;
  onVoided: () => void;
  mode?: "draft" | "revise";
  onExit?: () => void;
}) {
  const router = useRouter();
  const confirmAction = useConfirm();
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [emailing, setEmailing] = useState(false);
  const [emailSent, setEmailSent] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [issuedAt, setIssuedAt] = useState(toISODate(new Date()));
  const [dirty, setDirty] = useState(false);
  const markDirty = useCallback(() => setDirty(true), []);
  const revising = mode === "revise";

  // Unsaved-changes guard — matches QuoteEditor.
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const [title, setTitle] = useState(invoice.title);
  const [description, setDescription] = useState(invoice.description);
  const [vatRateBp, setVatRateBp] = useState(invoice.vatRateBp);
  const [paymentDueDays, setPaymentDueDays] = useState(invoice.paymentDueDays);
  const [clientIsBusiness, setClientIsBusiness] = useState(invoice.clientIsBusiness);
  const [isCisReverseCharge, setIsCisReverseCharge] = useState(invoice.isCisReverseCharge);
  const [client, setClient] = useState<PickableClient | null>(
    invoice.client
      ? {
          id: invoice.client.id,
          name: invoice.client.name,
          companyName: invoice.client.companyName,
          email: invoice.client.email,
          phone: invoice.client.phone,
          addressLine1: invoice.client.addressLine1,
          addressLine2: invoice.client.addressLine2,
          city: invoice.client.city,
          county: invoice.client.county,
          postcode: invoice.client.postcode,
        }
      : null,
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
    markDirty();
    setVatRateBp(bp);
    // The invoice-level rate is the default: apply it to every line so the
    // server's per-line VAT computation and this preview agree.
    setLines((prev) => prev.map((l) => ({ ...l, vatRateBp: bp })));
  }

  function updateLine(idx: number, patch: Partial<DraftLine>) {
    markDirty();
    setLines((prev) => prev.map((l, i) => (i === idx ? { ...l, ...patch } : l)));
  }

  function addLine() {
    markDirty();
    setLines((prev) => [...prev, { description: "", quantity: 1, unit: "", unitCostPence: null, labourHours: null, labourRatePencePerHour: null, vatRateBp, isConfirmed: true }]);
  }

  function removeLine(idx: number) {
    markDirty();
    setLines((prev) => prev.filter((_, i) => i !== idx));
  }

  async function save(): Promise<InvoiceDto | null> {
    setSaving(true);
    onError(null);
    try {
      const data = await clientApi<{ invoice: InvoiceDto }>(`/api/invoices/${invoice.id}`, {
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
          revise: revising || undefined,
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
      const updated = data.invoice ?? invoice;
      onUpdated(updated);
      setDirty(false);
      return updated;
    } catch (e) {
      onError(errorMessage(e, "Could not save invoice"));
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function send() {
    if (!await confirmAction({ title: "Send invoice?", message: "Send this invoice? It sets the issue date (tax point), due date and status, and is locked afterwards.", confirmLabel: "Send" })) return;
    setSending(true);
    onError(null);
    try {
      // Persist any in-progress edits first — otherwise unsaved changes would be
      // silently lost once the invoice is locked as SENT.
      const saved = await save();
      if (!saved) return;
      const data = await clientApi<{ invoice: InvoiceDto }>(`/api/invoices/${saved.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "SENT", issuedAt }),
      });
      onUpdated(data.invoice ?? saved);
      router.refresh();
    } catch (e) {
      onError(errorMessage(e, "Could not send invoice"));
    } finally {
      setSending(false);
    }
  }

  async function sendUpdated() {
    if (!await confirmAction({ title: "Send updated invoice?", message: `Send the updated invoice (revision ${invoice.revision + 1}) to the client? The current PDF will be emailed.`, confirmLabel: "Send" })) return;
    setEmailing(true);
    setEmailSent(false);
    onError(null);
    try {
      // Persist the edits first (snapshots the old amount and bumps the
      // revision) so the emailed PDF matches what is now on record.
      const saved = await save();
      if (!saved) return;
      await clientApi(`/api/invoices/${saved.id}/email`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          to: null,
          subject: `Invoice ${saved.invoiceNumber} — revised amount`,
          message: `Dear {CLIENT_NAME},\n\nPlease find attached our revised invoice {INVOICE_NUMBER} for the updated amount.\n\nKind regards,\n{BUSINESS_NAME}`,
        }),
      });
      setEmailSent(true);
    } catch (e) {
      onError(errorMessage(e, "Could not send the updated invoice"));
    } finally {
      setEmailing(false);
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
      const data = await clientApi<{ output?: { lineItems?: DraftLine[] } }>("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "draftInvoice", quotationId: invoice.sourceQuotationId, input: { vatRateBp } }),
      });
      const items = data.output?.lineItems ?? [];
      if (items.length === 0) {
        onError("AI returned no line items. Try again.");
        return;
      }
      setLines(items.map((li) => ({ ...li, vatRateBp: li.vatRateBp ?? vatRateBp, isAiSuggested: true, isConfirmed: false })));
    } catch (e) {
      onError(errorMessage(e, "AI could not draft line items"));
    } finally {
      setAiBusy(false);
    }
  }

  async function markAiReviewed() {
    onError(null);
    try {
      const data = await clientApi<{ invoice: InvoiceDto }>(`/api/invoices/${invoice.id}/review-ai`, { method: "POST" });
      onUpdated({ ...(data.invoice ?? invoice), aiWarningsJson: null });
    } catch (e) {
      onError(errorMessage(e, "Could not mark AI content as reviewed"));
    }
  }

  return (
    <div className="mt-6 space-y-6">
      {revising ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 px-4 py-3" data-testid="revise-banner">
          <p className="text-sm text-blue-900">
            Revising a sent invoice — revision {invoice.revision} → {invoice.revision + 1}. The previous amount stays on
            record; the client will see the updated total.
          </p>
          {onExit ? (
            <button type="button" onClick={onExit} className="text-sm font-medium text-blue-700 hover:text-blue-900">
              Back to summary
            </button>
          ) : null}
        </div>
      ) : null}
      <AiReviewBanner warningsJson={invoice.aiWarningsJson} onReview={markAiReviewed} />
      <div className="grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <Card className="p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Client" className="sm:col-span-2">
              <ClientPicker
                value={client}
                onSelect={(c) => {
                  markDirty();
                  setClient(c);
                }}
                onClear={() => {
                  markDirty();
                  setClient(null);
                }}
              />
              <div className="mt-2 rounded-lg bg-slate-50 px-3 py-2">
                <p className="text-xs font-medium uppercase tracking-wide text-slate-400">Bill to</p>
                <BillToAddress billTo={billToPreview(client, invoice)} emptyLabel="No client — select one above" />
              </div>
            </Field>
            <Field label="Title">
              <Input
                value={title}
                onChange={(e) => {
                  markDirty();
                  setTitle(e.target.value);
                }}
                placeholder="Invoice title"
              />
            </Field>
            <Field label="Payment due (days)">
              <Input
                inputMode="numeric"
                value={String(paymentDueDays)}
                onChange={(e) => {
                  markDirty();
                  setPaymentDueDays(Number(e.target.value));
                }}
              />
            </Field>
            <Field label="Client type">
              <Select
                value={clientIsBusiness ? "business" : "consumer"}
                onChange={(e) => {
                  markDirty();
                  setClientIsBusiness(e.target.value === "business");
                }}
              >
                <option value="business">Business (B2B)</option>
                <option value="consumer">Consumer (B2C)</option>
              </Select>
            </Field>
            <Field label="VAT rate (%)">
              <PercentInput valueBp={vatRateBp} onChange={(bp) => changeVatRate(bp ?? 2000)} />
            </Field>
            <Field label="CIS reverse charge" className="sm:col-span-2">
              <label className="flex items-start gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={isCisReverseCharge}
                  onChange={(e) => {
                    markDirty();
                    setIsCisReverseCharge(e.target.checked);
                  }}
                  className="mt-1 size-4"
                />
                <span>
                  CIS subcontractor — reverse charge (VAT Act 1994 Section 55A). No VAT charged; the customer self-accounts for it.
                </span>
              </label>
            </Field>
            <Field label="Description" className="sm:col-span-2">
              <Textarea
                rows={2}
                value={description}
                onChange={(e) => {
                  markDirty();
                  setDescription(e.target.value);
                }}
                placeholder="Optional note for the invoice"
                maxLength={10_000}
              />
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
          <h2 className="text-sm font-semibold text-slate-800">{revising ? "Revision" : "Send"}</h2>
          {revising ? (
            <p className="mt-1 text-xs text-slate-500">
              The invoice is already sent — save the change and email the updated PDF to the client.
            </p>
          ) : (
            <>
              <p className="mt-1 text-xs text-slate-500">Issue date (tax point):</p>
              <Input
                type="date"
                className="mt-2"
                value={issuedAt}
                onChange={(e) => {
                  markDirty();
                  setIssuedAt(e.target.value);
                }}
                aria-label="Issue date"
              />
            </>
          )}
          <div className="mt-3 flex flex-col gap-2">
            {revising ? (
              <>
                <Button type="button" onClick={() => void sendUpdated()} loading={emailing} loadingLabel="Sending…" icon={<Send className="size-4" aria-hidden />} fullWidth>
                  Save & send updated invoice
                </Button>
                <Button type="button" variant="secondary" onClick={() => void save()} loading={saving} loadingLabel="Saving…" icon={<Save className="size-4" aria-hidden />} fullWidth>
                  Save revision only
                </Button>
                {emailSent ? (
                  <p className="text-xs text-green-700" data-testid="revise-email-sent">
                    Updated invoice emailed to the client.
                  </p>
                ) : null}
              </>
            ) : (
              <>
                <Button type="button" onClick={() => void save()} loading={saving} loadingLabel="Saving…" icon={<Save className="size-4" aria-hidden />} fullWidth>
                  Save draft
                </Button>
                <Button type="button" variant="secondary" onClick={() => void send()} loading={sending} loadingLabel="Sending…" icon={<Send className="size-4" aria-hidden />} fullWidth disabled={Boolean(invoice.aiWarningsJson)}>
                  Send invoice
                </Button>
                {invoice.aiWarningsJson ? (
                  <p className="text-xs text-amber-700" data-testid="invoice-ai-pending-note">
                    Review the AI-drafted content above before sending.
                  </p>
                ) : null}
              </>
            )}
            <Button type="button" variant="secondary" onClick={() => window.open(`/api/invoices/${invoice.id}/pdf`, "_blank", "noopener,noreferrer")} icon={<Download className="size-4" aria-hidden />} fullWidth>
              Download PDF
            </Button>
            <VoidButton invoice={invoice} onDone={onVoided} />
          </div>
        </Card>
      </div>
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
  onRevise,
}: {
  invoice: InvoiceDto;
  onUpdated: (next: InvoiceDto) => void;
  onVoided: () => void;
  onRevise?: () => void;
}) {
  const router = useRouter();
  const [cisDeductions, setCisDeductions] = useState<Array<{ id: string; invoiceId: string; amountPence: number; rate: number; deductionDate: string; notes: string | null; recordedAt: string }>>([]);

  // Load existing CIS deductions for this invoice
  useEffect(() => {
    void clientApi<{ deductions: Array<{ id: string; invoiceId: string; amountPence: number; rate: number; deductionDate: string; notes: string | null; recordedAt: string }> }>(`/api/cis/deductions`)
      .then((res) => {
        setCisDeductions(res.deductions.filter((d) => d.invoiceId === invoice.id));
      })
      .catch(() => {});
  }, [invoice.id]);
  return (
    <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_320px]">
      <div className="space-y-6">
        <Card className="p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-400">
                Bill to{invoice.clientIsBusiness ? " (B2B)" : " (B2C)"}
              </p>
              <BillToAddress billTo={billToFromInvoice(invoice)} emptyLabel="No client" />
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

        {invoice.status !== "VOID" ? (
          <PaymentsPanel invoice={invoice} onUpdated={onUpdated} readOnly={invoice.status === "PAID"} />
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

        <CisDeductionForm
          invoice={invoice}
          existingDeductions={cisDeductions}
          onRecorded={() => {
            void clientApi<{ deductions: Array<{ id: string; invoiceId: string; amountPence: number; rate: number; deductionDate: string; notes: string | null; recordedAt: string }> }>(`/api/cis/deductions`)
              .then((res) => setCisDeductions(res.deductions.filter((d) => d.invoiceId === invoice.id)))
              .catch(() => {});
          }}
        />

        <Button type="button" variant="secondary" onClick={() => window.open(`/api/invoices/${invoice.id}/pdf`, "_blank", "noopener,noreferrer")} icon={<Download className="size-4" aria-hidden />} fullWidth>
          Download PDF
        </Button>

        {invoice.status !== "PAID" && invoice.status !== "VOID" ? (
          <InvoiceEmailPanel invoice={invoice} />
        ) : null}

        {invoice.status === "SENT" || invoice.status === "PARTIAL" || invoice.status === "OVERDUE" ? (
          <ChaserButton invoice={invoice} />
        ) : null}

        {invoice.status === "OVERDUE" || invoice.status === "SENT" || invoice.status === "PARTIAL" ? (
          <ReminderHistory invoiceId={invoice.id} />
        ) : null}

        {canRevise.includes(invoice.status) ? (
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <Button type="button" variant="secondary" size="md" icon={<PencilLine className="size-4" aria-hidden />} fullWidth onClick={onRevise}>
              Revise invoice
            </Button>
            <p className="mt-2 text-xs text-slate-500">Edit the amount and resend the updated PDF. The previous amount stays on record.</p>
          </div>
        ) : null}

        {canVoid.includes(invoice.status) ? (
          <div className="rounded-lg border border-slate-200 bg-white p-4">
            <VoidButton invoice={invoice} onDone={onVoided} />
          </div>
        ) : null}

        {invoice.status === "PAID" ? (
          <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4">
            {invoice.creditNotes && invoice.creditNotes.length > 0 ? (
              <div className="mb-3">
                <p className="text-sm font-medium text-emerald-800">
                  {invoice.creditNotes.length} credit note{invoice.creditNotes.length > 1 ? "s" : ""} totalling{" "}
                  {formatPenceAsGBP(invoice.creditNotes.reduce((sum, cn) => sum + cn.grandTotalPence, 0))}
                </p>
                <div className="mt-2 space-y-1">
                  {invoice.creditNotes.map((cn) => (
                    <Link
                      key={cn.id}
                      href={`/credit-notes/${cn.id}`}
                      className="flex items-center gap-2 text-xs text-emerald-700 hover:text-emerald-900 hover:underline"
                    >
                      <span className="font-mono">{cn.invoiceNumber}</span>
                      <span>—</span>
                      <span>{formatPenceAsGBP(cn.grandTotalPence)}</span>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${cn.status === "ISSUED" ? "bg-emerald-100 text-emerald-700" : cn.status === "DRAFT" ? "bg-slate-100 text-slate-600" : "bg-slate-100 text-slate-400"}`}>
                        {cn.status}
                      </span>
                    </Link>
                  ))}
                </div>
              </div>
            ) : null}
            <Button
              type="button"
              variant="secondary"
              size="md"
              icon={<PencilLine className="size-4" aria-hidden />}
              fullWidth
              onClick={() => router.push(`/credit-notes/new?invoiceId=${invoice.id}&invoiceNumber=${invoice.invoiceNumber}`)}
            >
              {invoice.creditNotes && invoice.creditNotes.length > 0 ? "Issue additional credit note" : "Create credit note"}
            </Button>
            <p className="mt-2 text-xs text-slate-500">Issue a credit note to correct or reverse this paid invoice.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

function VoidButton({ invoice, onDone }: { invoice: InvoiceDto; onDone?: () => void }) {
  const router = useRouter();
  const confirmAction = useConfirm();
  const promptAction = usePrompt();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function voidIt() {
    const reason = await promptAction({ title: "Void reason", message: "Why is this invoice being voided? (kept on record)", inputLabel: "Reason", placeholder: "Optional reason", required: false, confirmLabel: "Continue" });
    if (reason === null) return;
    if (!await confirmAction({ title: "Void invoice?", message: "Void this invoice? It stays on record for HMRC but can no longer be paid.", variant: "danger", confirmLabel: "Void" })) return;
    setBusy(true);
    setError(null);
    try {
      await clientApi(`/api/invoices/${invoice.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: "VOID", voidReason: reason || undefined }),
      });
      router.refresh();
      onDone?.();
    } catch (e) {
      setError(errorMessage(e, "Could not void invoice"));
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