"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Send, Save, Trash2, Plus, Download, Ban } from "lucide-react";
import { Card, Spinner, InvoiceStatusBadge } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Textarea, MoneyInput, Select } from "@/components/ui/inputs";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { usePrompt } from "@/components/ui/PromptDialog";
import { formatPenceAsGBP } from "@/lib/money";
import { clientApi, errorMessage } from "@/lib/client-api";
import { CreditNoteEmailPanel } from "./CreditNoteEmailPanel";
import type { InvoiceDto } from "@/server/invoices";
import type { InvoiceStatus } from "@prisma/client";
import type { InvoiceDraftLine } from "@/lib/draft-line";

type DraftLine = InvoiceDraftLine;

const emptyLine = (): DraftLine => ({
  description: "",
  quantity: 1,
  unit: "",
  unitCostPence: null,
  labourHours: null,
  labourRatePencePerHour: null,
  vatRateBp: 2000,
  isConfirmed: true,
});

export function CreditNoteEditor({ creditNoteId }: { creditNoteId: string }) {
  const router = useRouter();
  const confirmAction = useConfirm();
  const promptAction = usePrompt();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [reason, setReason] = useState("");
  const [lineItems, setLineItems] = useState<DraftLine[]>([emptyLine()]);
  const [originalInvoiceNumber, setOriginalInvoiceNumber] = useState<string | null>(null);
  const [originalIssuedAt, setOriginalIssuedAt] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("DRAFT");
  const [creditNote, setCreditNote] = useState<InvoiceDto | null>(null);

  // Allocation state
  const [allocating, setAllocating] = useState(false);
  const [allocTargetInvoiceId, setAllocTargetInvoiceId] = useState("");
  const [eligibleInvoices, setEligibleInvoices] = useState<{ id: string; invoiceNumber: string; outstandingPence: number; clientName: string }[]>([]);
  const [showAllocPanel, setShowAllocPanel] = useState(false);

  // Void state
  const [voiding, setVoiding] = useState(false);

  const cancelledRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await clientApi<{ creditNote: InvoiceDto }>(`/api/credit-notes/${creditNoteId}`);
      if (cancelledRef.current) return;
      const cn = data.creditNote;
      setTitle(cn.title);
      setDescription(cn.description);
      setReason(cn.creditNoteReason ?? "");
      setLineItems(
        cn.lineItems.length > 0
          ? cn.lineItems.map((li) => ({
              id: li.id,
              description: li.description,
              quantity: li.quantity,
              unit: li.unit,
              unitCostPence: li.unitCostPence,
              labourHours: li.labourHours,
              labourRatePencePerHour: li.labourRatePencePerHour,
              vatRateBp: li.vatRateBp,
              isConfirmed: li.isConfirmed,
            }))
          : [emptyLine()]
      );
      setStatus(cn.status);
      setCreditNote(cn);

      // Load original invoice reference
      if (cn.creditNoteOfId) {
        try {
          const origData = await clientApi<{ invoice: InvoiceDto }>(`/api/invoices/${cn.creditNoteOfId}`);
          if (cancelledRef.current) return;
          setOriginalInvoiceNumber(origData.invoice.invoiceNumber);
          setOriginalIssuedAt(origData.invoice.issuedAt);
        } catch {
          // Original invoice may not be accessible
        }
      }
    } catch (e) {
      if (cancelledRef.current) return;
      setError(errorMessage(e, "Failed to load credit note"));
    } finally {
      if (cancelledRef.current) return;
      setLoading(false);
    }
  }, [creditNoteId]);

  useEffect(() => {
    cancelledRef.current = false;
    async function run() {
      await load();
    }
    void run();
    return () => { cancelledRef.current = true; };
  }, [load]);

  const isDraft = status === "DRAFT";

  function updateLine(index: number, patch: Partial<DraftLine>) {
    setLineItems((prev) => prev.map((li, i) => (i === index ? { ...li, ...patch } : li)));
  }

  function removeLine(index: number) {
    setLineItems((prev) => prev.filter((_, i) => i !== index));
  }

  // Compute totals
  const netTotal = lineItems.reduce((sum, li) => {
    if (li.isConfirmed === false) return sum;
    if (li.labourHours && li.labourHours > 0 && li.labourRatePencePerHour != null) {
      return sum + Math.round(li.labourHours * li.labourRatePencePerHour);
    }
    if (li.unitCostPence != null && li.quantity > 0) {
      return sum + Math.round(li.quantity * li.unitCostPence);
    }
    return sum;
  }, 0);

  async function saveDraft() {
    setSaving(true);
    setError(null);
    try {
      await clientApi(`/api/credit-notes/${creditNoteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          reason,
          lineItems: lineItems.map((li) => ({
            description: li.description,
            quantity: li.quantity,
            unit: li.unit,
            unitCostPence: li.unitCostPence,
            labourHours: li.labourHours,
            labourRatePencePerHour: li.labourRatePencePerHour,
            vatRateBp: li.vatRateBp,
            isConfirmed: li.isConfirmed,
          })),
        }),
      });
      await load();
    } catch (e) {
      setError(errorMessage(e, "Failed to save credit note"));
    } finally {
      setSaving(false);
    }
  }

  async function issue() {
    setSaving(true);
    setError(null);
    try {
      // Save first so line item edits aren't lost
      await clientApi(`/api/credit-notes/${creditNoteId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title,
          description,
          reason,
          lineItems: lineItems.map((li) => ({
            description: li.description,
            quantity: li.quantity,
            unit: li.unit,
            unitCostPence: li.unitCostPence,
            labourHours: li.labourHours,
            labourRatePencePerHour: li.labourRatePencePerHour,
            vatRateBp: li.vatRateBp,
            isConfirmed: li.isConfirmed,
          })),
        }),
      });
      await clientApi(`/api/credit-notes/${creditNoteId}/issue`, {
        method: "POST",
      });
      await load();
    } catch (e) {
      setError(errorMessage(e, "Failed to issue credit note"));
    } finally {
      setSaving(false);
    }
  }

  async function deleteDraft() {
    if (!await confirmAction({ title: "Delete draft credit note?", message: "Delete this draft credit note? This cannot be undone.", variant: "danger", confirmLabel: "Delete" })) return;
    setSaving(true);
    setError(null);
    try {
      await clientApi(`/api/credit-notes/${creditNoteId}`, { method: "DELETE" });
      router.push("/credit-notes");
    } catch (e) {
      setError(errorMessage(e, "Failed to delete credit note"));
    } finally {
      setSaving(false);
    }
  }

  async function downloadPdf() {
    window.open(`/api/credit-notes/${creditNoteId}/pdf`, "_blank", "noopener,noreferrer");
  }

  async function loadEligibleInvoices() {
    try {
      const data = await clientApi<{ items: InvoiceDto[] }>(
        "/api/invoices?status=SENT&status=PARTIAL&status=OVERDUE&status=PAID&limit=100",
      );
      setEligibleInvoices(
        (data.items ?? []).map((inv) => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber,
          outstandingPence: inv.outstandingPence,
          clientName: inv.client?.companyName || inv.client?.name || "No client",
        })),
      );
    } catch {
      // Silently fail — eligible invoices are best-effort
    }
  }

  async function allocate() {
    if (!allocTargetInvoiceId) return;
    setAllocating(true);
    setError(null);
    try {
      await clientApi(`/api/credit-notes/${creditNoteId}/allocate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId: allocTargetInvoiceId }),
      });
      await load();
      setShowAllocPanel(false);
      setAllocTargetInvoiceId("");
    } catch (e) {
      setError(errorMessage(e, "Failed to allocate credit note"));
    } finally {
      setAllocating(false);
    }
  }

  async function voidCreditNote() {
    const reason = await promptAction({ title: "Void reason", message: "Why is this credit note being voided? (kept on record)", inputLabel: "Reason", placeholder: "Optional reason", required: false, confirmLabel: "Continue" });
    if (reason === null) return;
    if (!await confirmAction({ title: "Void credit note?", message: "Void this credit note? It stays on record for HMRC but can no longer be allocated.", variant: "danger", confirmLabel: "Void" })) return;
    setVoiding(true);
    setError(null);
    try {
      await clientApi(`/api/credit-notes/${creditNoteId}/void`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason: reason || undefined }),
      });
      await load();
    } catch (e) {
      setError(errorMessage(e, "Failed to void credit note"));
    } finally {
      setVoiding(false);
    }
  }

  function openAllocPanel() {
    setShowAllocPanel(true);
    void loadEligibleInvoices();
  }

  if (loading) {
    return (
      <Card className="flex items-center justify-center p-12">
        <Spinner className="size-6 text-slate-500 dark:text-zinc-400" />
      </Card>
    );
  }

  if (error && !title) {
    return (
      <Card className="p-6 text-center">
        <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
        <Button variant="secondary" className="mt-4" onClick={() => router.push("/credit-notes")}>
          Back to credit notes
        </Button>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{title || "Credit Note"}</h1>
          <div className="mt-1 flex items-center gap-2 text-sm text-slate-500 dark:text-zinc-400">
            <InvoiceStatusBadge status={status as InvoiceStatus} />
            {originalInvoiceNumber ? (
              <span>Ref: Invoice {originalInvoiceNumber}</span>
            ) : null}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {isDraft ? (
            <>
              <Button variant="secondary" size="sm" onClick={saveDraft} disabled={saving}>
                <Save className="mr-1.5 size-4" aria-hidden /> Save
              </Button>
              <Button size="sm" onClick={issue} disabled={saving}>
                <Send className="mr-1.5 size-4" aria-hidden /> Issue
              </Button>
              <Button variant="ghost" size="sm" onClick={deleteDraft} disabled={saving} className="text-red-500 hover:text-red-600">
                <Trash2 className="mr-1.5 size-4" aria-hidden /> Delete
              </Button>
            </>
          ) : (
            <>
              <Button variant="secondary" size="sm" onClick={downloadPdf}>
                <Download className="mr-1.5 size-4" aria-hidden /> PDF
              </Button>
              <Button
                variant="danger"
                size="sm"
                onClick={() => void voidCreditNote()}
                loading={voiding}
                loadingLabel="Voiding…"
              >
                <Ban className="mr-1.5 size-4" aria-hidden /> Void
              </Button>
            </>
          )}
        </div>
      </div>

      {/* HMRC 14-day issuance warning */}
      {!isDraft && originalIssuedAt && creditNote?.issuedAt ? (() => {
        const origDate = new Date(originalIssuedAt);
        const cnDate = new Date(creditNote.issuedAt);
        const diffDays = Math.floor((cnDate.getTime() - origDate.getTime()) / (1000 * 60 * 60 * 24));
        if (diffDays > 14) {
          return (
            <Card className="border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-medium text-amber-800">
                This credit note was issued {diffDays} days after the original invoice. HMRC requires credit notes to be issued within 14 days.
              </p>
            </Card>
          );
        }
        return null;
      })() : null}

      {error ? (
        <Card className="border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</Card>
      ) : null}

      {/* Details */}
      <Card className="p-6">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Title">
            <Input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={!isDraft}
              placeholder="Credit note title"
            />
          </Field>
          <Field label="Reason for credit note">
            <Input
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              disabled={!isDraft}
              placeholder="e.g. Work cancelled, overcharge correction"
            />
          </Field>
        </div>
        <Field label="Description" className="mt-4">
          <Textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            disabled={!isDraft}
            placeholder="Additional details about this credit note"
            rows={3}
          />
        </Field>
      </Card>

      {/* Line items */}
      <Card className="p-6">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Credit line items</h2>
          {isDraft ? (
            <Button variant="secondary" size="sm" onClick={() => setLineItems((prev) => [...prev, emptyLine()])}>
              <Plus className="mr-1 size-4" aria-hidden /> Add line
            </Button>
          ) : null}
        </div>

        <div className="space-y-3">
          {lineItems.map((li, i) => (
            <div key={i} className="flex flex-col gap-2 rounded-lg border border-slate-200 p-3 sm:flex-row sm:items-start">
              <div className="flex-1 space-y-2">
                <Input
                  value={li.description}
                  onChange={(e) => updateLine(i, { description: e.target.value })}
                  disabled={!isDraft}
                  placeholder="Description"
                />
                <div className="flex gap-2">
                  <Input
                    type="number"
                    value={li.quantity}
                    onChange={(e) => updateLine(i, { quantity: Number(e.target.value) })}
                    disabled={!isDraft}
                    className="w-20"
                    placeholder="Qty"
                  />
                  <Input
                    value={li.unit}
                    onChange={(e) => updateLine(i, { unit: e.target.value })}
                    disabled={!isDraft}
                    className="w-20"
                    placeholder="Unit"
                  />
                  <MoneyInput
                    valuePence={li.unitCostPence}
                    onChange={(pence) => updateLine(i, { unitCostPence: pence })}
                    disabled={!isDraft}
                    className="w-32"
                    placeholder="Unit price"
                  />
                </div>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-medium text-emerald-700 dark:text-emerald-400">
                  {formatPenceAsGBP(
                    li.labourHours && li.labourHours > 0 && li.labourRatePencePerHour != null
                      ? Math.round(li.labourHours * li.labourRatePencePerHour)
                      : li.unitCostPence != null && li.quantity > 0
                        ? Math.round(li.quantity * li.unitCostPence)
                        : 0
                  )}
                </span>
                {isDraft ? (
                  <Button aria-label="Remove line item"
                    variant="ghost"
                    size="sm"
                    onClick={() => removeLine(i)}
                    className="text-slate-500 dark:text-zinc-400 hover:text-red-500"
                  >
                    <Trash2 className="size-4" aria-hidden />
                  </Button>
                ) : null}
              </div>
            </div>
          ))}
        </div>

        {/* Totals */}
        <div className="mt-4 border-t border-slate-200 pt-4">
          <div className="flex justify-end">
            <div className="w-64 space-y-1">
              <div className="flex justify-between text-sm">
                <span className="text-slate-500 dark:text-zinc-400">Net credit</span>
                <span className="font-medium">{formatPenceAsGBP(netTotal)}</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1 text-base font-bold">
                <span className="text-emerald-700 dark:text-emerald-400">Total credit</span>
                <span className="text-emerald-700 dark:text-emerald-400">{formatPenceAsGBP(netTotal)}</span>
              </div>
            </div>
          </div>
        </div>
      </Card>

      {/* Original invoice reference */}
      {originalInvoiceNumber ? (
        <Card className="p-4">
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            This credit note references Invoice <span className="font-medium text-slate-900">{originalInvoiceNumber}</span>
            {originalIssuedAt ? ` (issued ${originalIssuedAt})` : ""}
          </p>
        </Card>
      ) : null}

      {/* Email / share panel (issued only) */}
      {!isDraft && creditNote ? (
        <CreditNoteEmailPanel creditNote={creditNote} />
      ) : null}

      {/* Allocation panel (issued only) */}
      {!isDraft && creditNote ? (
        <Card className="p-4">
          <h3 className="text-sm font-semibold text-slate-900">Allocate to invoice</h3>
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Apply this credit note&apos;s value against an outstanding invoice.
          </p>

          {creditNote.payments && creditNote.payments.length > 0 ? (
            <div className="mt-3">
              <p className="text-xs font-medium text-slate-600">Existing allocations:</p>
              <ul className="mt-1 space-y-1">
                {creditNote.payments.map((p) => (
                  <li key={p.id} className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                    <span className="font-mono">{p.reference}</span>
                    <span>{formatPenceAsGBP(Math.abs(Number(p.amountPence)))}</span>
                    <span className="text-slate-500 dark:text-zinc-400">via {p.method}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {showAllocPanel ? (
            <div className="mt-3 space-y-3 rounded-lg border border-slate-200 p-3">
              <Field label="Select invoice">
                <Select
                  value={allocTargetInvoiceId}
                  onChange={(e) => setAllocTargetInvoiceId(e.target.value)}
                >
                  <option value="">Choose an invoice…</option>
                  {eligibleInvoices.map((inv) => (
                    <option key={inv.id} value={inv.id}>
                      {inv.invoiceNumber} — {inv.clientName} — {formatPenceAsGBP(inv.outstandingPence)} outstanding
                    </option>
                  ))}
                </Select>
              </Field>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  onClick={() => void allocate()}
                  loading={allocating}
                  loadingLabel="Allocating…"
                  disabled={!allocTargetInvoiceId}
                >
                  Allocate
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setShowAllocPanel(false)}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="mt-3"
              onClick={openAllocPanel}
            >
              Allocate to invoice
            </Button>
          )}
        </Card>
      ) : null}
    </div>
  );
}
