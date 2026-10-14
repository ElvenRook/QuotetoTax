"use client";

import { useState } from "react";
import { Plus } from "lucide-react";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { formatPenceAsGBP } from "@/lib/money";
import type { InvoiceDto } from "@/server/invoices";

interface CisDeduction {
  id: string;
  invoiceId: string;
  amountPence: number;
  rate: number;
  deductionDate: string;
  notes: string | null;
  recordedAt: string;
}

/**
 * CIS deduction form shown on the invoice detail page sidebar.
 * Allows recording a CIS deduction against a sent/paid invoice.
 * GAPROADMAP.md 5.1: CisDeductionForm on invoice detail — record deduction.
 */
export function CisDeductionForm({
  invoice,
  existingDeductions = [],
  onRecorded,
}: {
  invoice: InvoiceDto;
  existingDeductions?: CisDeduction[];
  onRecorded?: () => void;
}) {
  const [amountPence, setAmountPence] = useState<number | null>(null);
  const [deductionDate, setDeductionDate] = useState(() => new Date().toISOString().split("T")[0]);
  const [notes, setNotes] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  const rateBp = invoice.cisDeductionRate;
  const ratePercent = (rateBp / 100).toFixed(1);

  // Auto-calculate deduction from net + rate if no manual amount
  const autoAmount = Math.round((invoice.netSubtotalPence * rateBp) / 10_000);
  const effectiveAmount = amountPence ?? autoAmount;

  async function handleRecord() {
    if (effectiveAmount <= 0) {
      setError("Deduction amount must be greater than zero.");
      return;
    }
    setBusy(true);
    setError(null);
    setSuccess(false);
    try {
      await clientApi(`/api/invoices/${invoice.id}/cis-deduction`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          amountPence: effectiveAmount,
          rate: rateBp,
          deductionDate,
          notes: notes.trim() || undefined,
        }),
      });
      setSuccess(true);
      setAmountPence(null);
      setNotes("");
      onRecorded?.();
    } catch (e) {
      setError(errorMessage(e, "Failed to record CIS deduction"));
    } finally {
      setBusy(false);
    }
  }

  const totalDeductionsPence = existingDeductions.reduce((sum, d) => sum + d.amountPence, 0);

  return (
    <Card className="p-4 sm:p-5">
      <h2 className="text-sm font-semibold text-slate-800 dark:text-zinc-200">CIS Deduction</h2>
      <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
        Record the contractor&apos;s CIS deduction at {ratePercent}% rate.
      </p>

      {existingDeductions.length > 0 && (
        <div className="mt-3 rounded-lg bg-slate-50 px-3 py-2">
          <p className="text-xs font-medium text-slate-600">
            {existingDeductions.length} deduction{existingDeductions.length === 1 ? "" : "s"} recorded
          </p>
          <p className="text-sm font-semibold text-slate-900">
            {formatPenceAsGBP(totalDeductionsPence)}
          </p>
        </div>
      )}

      <div className="mt-3 space-y-3">
        <Field label="Deduction amount" htmlFor="cisAmount">
          <MoneyInput
            id="cisAmount"
            valuePence={amountPence}
            onChange={setAmountPence}
            placeholder={formatPenceAsGBP(autoAmount)}
          />
          <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
            Default: {ratePercent}% of net = {formatPenceAsGBP(autoAmount)}
          </p>
        </Field>

        <Field label="Deduction date" htmlFor="cisDate">
          <Input
            id="cisDate"
            type="date"
            value={deductionDate}
            onChange={(e) => setDeductionDate(e.target.value)}
          />
        </Field>

        <Field label="Notes" htmlFor="cisNotes" optional>
          <Input
            id="cisNotes"
            placeholder="Optional notes"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            maxLength={2000}
          />
        </Field>

        {error && (
          <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
        )}
        {success && (
          <p className="rounded-lg bg-green-50 px-3 py-2 text-sm text-green-700">CIS deduction recorded.</p>
        )}

        <Button
          type="button"
          loading={busy}
          loadingLabel="Recording…"
          icon={<Plus className="size-4" aria-hidden />}
          fullWidth
          onClick={() => void handleRecord()}
          disabled={effectiveAmount <= 0}
        >
          Record deduction
        </Button>
      </div>
    </Card>
  );
}
