"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Sparkles, Send, Save, Trash2, Plus, Download } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Textarea, Select, MoneyInput, PercentInput } from "@/components/ui/inputs";
import { ClientPicker, type PickableClient } from "@/components/quote/ClientPicker";
import { BillToAddress, billToPreview } from "./BillToAddress";
import { VoidButton } from "./SentInvoiceView";
import { AiReviewBanner } from "@/components/ui/AiReviewBanner";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { mulQtyPrice, mulBp, formatPenceAsGBP, formatBpAsPercent } from "@/lib/money";
import { toISODate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";
import type { InvoiceDto } from "@/server/invoices";
import type { InvoiceDraftLine } from "@/lib/draft-line";
import { useToast } from "@/lib/use-toast";

type DraftLine = InvoiceDraftLine;

export function DraftEditor({
  invoice,
  onUpdated,
  onError: _onError,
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
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [sending, setSending] = useState(false);
  const [emailing, setEmailing] = useState(false);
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
      jobCostEntryId: li.jobCostEntryId,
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
            jobCostEntryId: l.jobCostEntryId ?? null,
          })),
        }),
      });
      const updated = data.invoice ?? invoice;
      onUpdated(updated);
      setDirty(false);
      return updated;
    } catch (e) {
      toast.error(errorMessage(e, "Could not save invoice"));
      return null;
    } finally {
      setSaving(false);
    }
  }

  async function send() {
    if (!await confirmAction({ title: "Send invoice?", message: "Send this invoice? It sets the issue date (tax point), due date and status, and is locked afterwards.", confirmLabel: "Send" })) return;
    setSending(true);
    try {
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
      toast.error(errorMessage(e, "Could not send invoice"));
    } finally {
      setSending(false);
    }
  }

  async function sendUpdated() {
    if (!await confirmAction({ title: "Send updated invoice?", message: `Send the updated invoice (revision ${invoice.revision + 1}) to the client? The current PDF will be emailed.`, confirmLabel: "Send" })) return;
    setEmailing(true);
    try {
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
      toast.success("Updated invoice emailed to the client.");
    } catch (e) {
      toast.error(errorMessage(e, "Could not send the updated invoice"));
    } finally {
      setEmailing(false);
    }
  }

  async function draftAiLines() {
    if (!invoice.sourceQuotationId) {
      toast.error("This invoice has no source quotation — attach line items manually.");
      return;
    }
    setAiBusy(true);
    try {
      const data = await clientApi<{ output?: { lineItems?: DraftLine[] } }>("/api/ai", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "draftInvoice", quotationId: invoice.sourceQuotationId, input: { vatRateBp } }),
      });
      const items = data.output?.lineItems ?? [];
      if (items.length === 0) {
        toast.error("AI returned no line items. Try again.");
        return;
      }
      setLines(items.map((li) => ({ ...li, vatRateBp: li.vatRateBp ?? vatRateBp, isAiSuggested: true, isConfirmed: false })));
    } catch (e) {
      toast.error(errorMessage(e, "AI could not draft line items"));
    } finally {
      setAiBusy(false);
    }
  }

  async function markAiReviewed() {
    try {
      const data = await clientApi<{ invoice: InvoiceDto }>(`/api/invoices/${invoice.id}/review-ai`, { method: "POST" });
      onUpdated({ ...(data.invoice ?? invoice), aiWarningsJson: null });
    } catch (e) {
      toast.error(errorMessage(e, "Could not mark AI content as reviewed"));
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
                <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">Bill to</p>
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
            <Field label="CIS reverse charge" groupLabel className="sm:col-span-2">
              <label className="flex items-start gap-2 text-sm text-slate-700 dark:text-zinc-300">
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
            <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Line items</h2>
            {invoice.sourceQuotationId ? (
              <Button type="button" variant="secondary" size="sm" loading={aiBusy} loadingLabel="Drafting…" onClick={() => void draftAiLines()} icon={<Sparkles className="size-4" aria-hidden />}>
                AI: draft from quotation
              </Button>
            ) : null}
          </div>

          <div className="mt-4 space-y-3">
            {lines.length === 0 ? (
              <p className="rounded-lg border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500 dark:text-zinc-400">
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
                      <button type="button" onClick={() => removeLine(i)} className="flex size-11 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-red-50 hover:text-red-600" aria-label="Remove line item">
                        <Trash2 className="size-4" aria-hidden />
                      </button>
                    </div>
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-zinc-400">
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
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Totals</h2>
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
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">{revising ? "Revision" : "Send"}</h2>
          {revising ? (
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              The invoice is already sent — save the change and email the updated PDF to the client.
            </p>
          ) : (
            <>
              <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">Issue date (tax point):</p>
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
                  <p className="text-xs text-amber-700 dark:text-amber-400" data-testid="invoice-ai-pending-note">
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
