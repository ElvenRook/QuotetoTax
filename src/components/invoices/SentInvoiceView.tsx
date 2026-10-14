"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Download, PencilLine, Ban } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { BillToAddress, billToFromInvoice } from "./BillToAddress";
import { PaymentsPanel } from "./PaymentsPanel";
import { InvoiceEmailPanel, ChaserButton } from "./InvoiceEmailPanel";
import { InvoiceInterestPanel } from "./InvoiceInterestPanel";
import { ReminderHistory } from "./ReminderPanel";
import { CisDeductionForm } from "./CisDeductionForm";
import { formatPenceAsGBP, formatBpAsPercent } from "@/lib/money";
import { clientApi, errorMessage } from "@/lib/client-api";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { usePrompt } from "@/components/ui/PromptDialog";
import type { InvoiceDto } from "@/server/invoices";
import type { InvoiceStatus } from "@prisma/client";

const canVoid: InvoiceStatus[] = ["DRAFT", "SENT", "PARTIAL", "OVERDUE"];
const canRevise: InvoiceStatus[] = ["SENT", "PARTIAL", "OVERDUE"];

export function SentView({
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
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">
                Bill to{invoice.clientIsBusiness ? " (B2B)" : " (B2C)"}
              </p>
              <BillToAddress billTo={billToFromInvoice(invoice)} emptyLabel="No client" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">Issued / due</p>
              <p className="mt-1 text-sm text-slate-900">
                {invoice.issuedAt ?? "—"} → {invoice.dueAt ?? "—"}
              </p>
            </div>
            <div className="sm:col-span-2">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">Description</p>
              <p className="mt-1 text-sm text-slate-600">{invoice.description || "—"}</p>
            </div>
          </div>
        </Card>

        <Card className="p-4 sm:p-6">
          <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">Line items</h2>
          <div className="mt-3 divide-y divide-slate-100">
            {invoice.lineItems.length === 0 ? (
              <p className="py-4 text-sm text-slate-500 dark:text-zinc-400">No line items.</p>
            ) : (
              invoice.lineItems.map((li) => (
                <div key={li.id} className="flex items-center justify-between gap-3 py-2.5">
                  <div className="min-w-0">
                    <p className="truncate text-sm text-slate-800 dark:text-zinc-200">{li.description || "—"}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-400">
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
              <div className="flex justify-between font-semibold text-red-600 dark:text-red-400">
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
            <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Total</p>
            <p className="mt-1 text-lg font-bold text-slate-900">{formatPenceAsGBP(invoice.grandTotalPence)}</p>
          </div>
          <div className="rounded-xl border border-slate-200 bg-white p-4">
            <p className="text-xs font-medium text-slate-500 dark:text-zinc-400">Outstanding</p>
            <p className="mt-1 text-lg font-bold text-red-600 dark:text-red-400">{formatPenceAsGBP(invoice.outstandingPence)}</p>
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
            <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">Edit the amount and resend the updated PDF. The previous amount stays on record.</p>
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
                      className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 hover:text-emerald-900 hover:underline"
                    >
                      <span className="font-mono">{cn.invoiceNumber}</span>
                      <span>—</span>
                      <span>{formatPenceAsGBP(cn.grandTotalPence)}</span>
                      <span className={`rounded px-1.5 py-0.5 text-[10px] font-medium ${cn.status === "ISSUED" ? "bg-emerald-100 text-emerald-700" : cn.status === "DRAFT" ? "bg-slate-100 text-slate-600" : "bg-slate-100 text-slate-500"}`}>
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
            <p className="mt-2 text-xs text-slate-500 dark:text-zinc-400">Issue a credit note to correct or reverse this paid invoice.</p>
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function VoidButton({ invoice, onDone }: { invoice: InvoiceDto; onDone?: () => void }) {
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
      {error ? <p className="mt-2 text-xs text-red-600 dark:text-red-400">{error}</p> : null}
    </div>
  );
}
