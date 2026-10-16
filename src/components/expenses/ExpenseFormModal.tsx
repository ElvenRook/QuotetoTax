"use client";

import { useState, useRef } from "react";
import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage, fieldErrors, type FieldErrors } from "@/lib/client-api";
import { vatComponentOfGrossPence } from "@/lib/calc/vat-rules";

interface HmrcCategory {
  id: string;
  name: string;
  code: string;
}

interface Expense {
  id: string;
  taxQuarterId: string;
  hmrcCategoryId: string;
  date: string;
  description: string;
  amountPence: string;
  vatRateBp: number | null;
  vatAmountPence: number | null;
  isVatReclaimable: boolean;
  receiptPath: string | null;
  hmrcCategory: HmrcCategory;
}

interface QuarterInfo {
  startDate: string;
  endDate: string;
}

/** Standard UK VAT rates offered on the form (basis points). */
const VAT_RATE_OPTIONS = [
  { label: "No VAT", value: "" },
  { label: "20% (standard)", value: "2000" },
  { label: "5% (reduced)", value: "500" },
  { label: "0%", value: "0" },
];

export function ExpenseFormModal({
  quarterId,
  quarter,
  expense,
  hmrcCategories,
  isVatRegistered,
  onClose,
  onSaved,
}: {
  quarterId: string;
  quarter: QuarterInfo;
  expense: Expense | null;
  hmrcCategories: HmrcCategory[];
  isVatRegistered?: boolean;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = Boolean(expense);
  const [date, setDate] = useState(expense?.date?.slice(0, 10) ?? new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState(expense?.description ?? "");
  const [hmrcCategoryId, setHmrcCategoryId] = useState(expense?.hmrcCategoryId ?? hmrcCategories[0]?.id ?? "");
  const [amountPence, setAmountPence] = useState<number | null>(expense ? Number(expense.amountPence) : null);
  const [vatRateBp, setVatRateBp] = useState<number | null>(expense?.vatRateBp ?? null);
  const [isVatReclaimable, setIsVatReclaimable] = useState(expense?.isVatReclaimable ?? false);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<FieldErrors | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const quarterStart = quarter.startDate.slice(0, 10);
  const quarterEnd = quarter.endDate.slice(0, 10);

  // Live preview of the VAT component of the gross amount.
  const vatPreviewPence =
    amountPence && vatRateBp ? vatComponentOfGrossPence(amountPence, vatRateBp) : 0;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!description.trim()) {
      setError("Description is required");
      return;
    }
    if (!amountPence || amountPence <= 0) {
      setError("Amount is required and must be positive");
      return;
    }

    setSaving(true);
    setError(null);
    setFieldErr(null);

    try {
      const body = {
        taxQuarterId: quarterId,
        hmrcCategoryId,
        date,
        description: description.trim(),
        amountPence,
        // amountPence is the gross paid; the server derives the VAT component
        // from the rate when vatAmountPence is omitted.
        vatRateBp,
        isVatReclaimable: vatRateBp ? isVatReclaimable : false,
      };

      let saved: { id: string };

      if (isEdit && expense) {
        saved = await clientApi<{ id: string }>(`/api/tax-quarters/${quarterId}/expenses/${expense.id}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      } else {
        saved = await clientApi<{ id: string }>(`/api/tax-quarters/${quarterId}/expenses`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        });
      }

      // Upload receipt if provided
      if (receiptFile && saved.id) {
        const formData = new FormData();
        formData.append("receipt", receiptFile);
        await clientApi(`/api/tax-quarters/${quarterId}/expenses/${saved.id}/receipt`, {
          method: "POST",
          body: formData,
        });
      }

      onSaved();
    } catch (e) {
      const fe = fieldErrors(e);
      if (fe) setFieldErr(fe);
      else setError(errorMessage(e, "Failed to save expense"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true">
      <div className="w-full max-w-lg rounded-xl bg-white shadow-xl max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-lg font-semibold text-slate-900">{isEdit ? "Edit expense" : "Add expense"}</h2>
          <button
            type="button"
            onClick={onClose}
            className="flex size-9 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-700"
            aria-label="Close"
          >
            <X className="size-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="px-5 py-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Date" htmlFor="expDate">
              <Input
                id="expDate"
                type="date"
                required
                min={quarterStart}
                max={quarterEnd}
                value={date}
                onChange={(e) => setDate(e.target.value)}
              />
            </Field>
            <Field label="HMRC category" htmlFor="expCat">
              <Select id="expCat" value={hmrcCategoryId} onChange={(e) => setHmrcCategoryId(e.target.value)}>
                {hmrcCategories.map((cat) => (
                  <option key={cat.id} value={cat.id}>{cat.name}</option>
                ))}
              </Select>
            </Field>
            <Field label="Description" htmlFor="expDesc" className="sm:col-span-2">
              <Input
                id="expDesc"
                required
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="e.g. Office stationery, fuel receipt"
              />
            </Field>
            <Field label="Amount (£)" htmlFor="expAmount" hint={vatRateBp ? "Gross, including VAT" : undefined}>
              <MoneyInput
                id="expAmount"
                valuePence={amountPence}
                onChange={setAmountPence}
              />
            </Field>
            {isVatRegistered && (
              <>
                <Field label="VAT rate" htmlFor="expVatRate">
                  <Select
                    id="expVatRate"
                    value={vatRateBp === null ? "" : String(vatRateBp)}
                    onChange={(e) => {
                      const v = e.target.value;
                      const bp = v === "" ? null : Number(v);
                      setVatRateBp(bp);
                      if (bp) setIsVatReclaimable(true);
                    }}
                  >
                    {VAT_RATE_OPTIONS.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </Select>
                </Field>
                {vatRateBp ? (
                  <div className="sm:col-span-2 flex flex-wrap items-center justify-between gap-3 rounded-lg bg-slate-50 px-3 py-2">
                    <p className="text-sm text-slate-600 dark:text-zinc-400">
                      Includes{" "}
                      <span className="font-medium text-slate-900 dark:text-zinc-100">
                        £{(vatPreviewPence / 100).toFixed(2)}
                      </span>{" "}
                      VAT
                    </p>
                    <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-zinc-300">
                      <input
                        type="checkbox"
                        checked={isVatReclaimable}
                        onChange={(e) => setIsVatReclaimable(e.target.checked)}
                        className="size-4 rounded border-slate-300"
                      />
                      VAT is reclaimable
                    </label>
                  </div>
                ) : null}
              </>
            )}
            <Field label="Receipt (optional)" htmlFor="expReceipt">
              <div className="flex items-center gap-2">
                <input
                  ref={fileInputRef}
                  id="expReceipt"
                  type="file"
                  accept="image/*,.pdf"
                  className="hidden"
                  onChange={(e) => setReceiptFile(e.target.files?.[0] ?? null)}
                />
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  icon={<Upload className="size-4" />}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {receiptFile ? receiptFile.name : "Choose file"}
                </Button>
                {receiptFile && (
                  <button type="button" onClick={() => setReceiptFile(null)} className="text-xs text-slate-500 dark:text-zinc-400 hover:text-red-600">
                    Remove
                  </button>
                )}
              </div>
              {expense?.receiptPath && !receiptFile && (
                <p className="mt-1 text-xs text-green-700 dark:text-green-400">Receipt attached</p>
              )}
            </Field>
          </div>

          {error && (
            <p role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          )}
          {fieldErr && Object.keys(fieldErr).length > 0 && (
            <div role="alert" className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              <ul className="list-inside list-disc space-y-0.5">
                {Object.entries(fieldErr).map(([key, messages]) =>
                  messages.map((m, i) => <li key={`${key}-${i}`}>{m}</li>),
                )}
              </ul>
            </div>
          )}

          <div className="mt-5 flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
            <Button type="submit" loading={saving} loadingLabel="Saving…">
              {isEdit ? "Save changes" : "Add expense"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
