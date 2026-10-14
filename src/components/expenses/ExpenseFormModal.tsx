"use client";

import { useState, useRef } from "react";
import { Upload, X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/inputs";
import { Field } from "@/components/ui/Field";
import { MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage, fieldErrors, type FieldErrors } from "@/lib/client-api";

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
  receiptPath: string | null;
  hmrcCategory: HmrcCategory;
}

interface QuarterInfo {
  startDate: string;
  endDate: string;
}

export function ExpenseFormModal({
  quarterId,
  quarter,
  expense,
  hmrcCategories,
  onClose,
  onSaved,
}: {
  quarterId: string;
  quarter: QuarterInfo;
  expense: Expense | null;
  hmrcCategories: HmrcCategory[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const isEdit = Boolean(expense);
  const [date, setDate] = useState(expense?.date?.slice(0, 10) ?? new Date().toISOString().slice(0, 10));
  const [description, setDescription] = useState(expense?.description ?? "");
  const [hmrcCategoryId, setHmrcCategoryId] = useState(expense?.hmrcCategoryId ?? hmrcCategories[0]?.id ?? "");
  const [amountPence, setAmountPence] = useState<number | null>(expense ? Number(expense.amountPence) : null);
  const [receiptFile, setReceiptFile] = useState<File | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErr, setFieldErr] = useState<FieldErrors | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const quarterStart = quarter.startDate.slice(0, 10);
  const quarterEnd = quarter.endDate.slice(0, 10);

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
            <Field label="Amount (£)" htmlFor="expAmount">
              <MoneyInput
                id="expAmount"
                valuePence={amountPence}
                onChange={setAmountPence}
              />
            </Field>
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
