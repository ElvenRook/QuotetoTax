"use client";

import { useState } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Select, Textarea } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";

const COST_TYPES = [
  { value: "LABOUR", label: "Labour" },
  { value: "MATERIAL", label: "Material" },
  { value: "EQUIPMENT", label: "Equipment" },
  { value: "SUBCONTRACTOR", label: "Subcontractor" },
  { value: "TRAVEL", label: "Travel" },
  { value: "DISPOSAL", label: "Disposal" },
  { value: "OTHER", label: "Other" },
];

export function CostEntryForm({
  jobId,
  availableAssets = [],
  onClose,
  onSaved,
}: {
  jobId: string;
  availableAssets?: Array<{ id: string; name: string }>;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [type, setType] = useState("LABOUR");
  const [description, setDescription] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().split("T")[0]);
  const [category, setCategory] = useState("");
  const [notes, setNotes] = useState("");
  const [assetId, setAssetId] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const amountPence = Math.round(parseFloat(amount) * 100);
    if (!Number.isFinite(amountPence) || amountPence <= 0) {
      setError("Amount must be a positive number");
      return;
    }

    setSaving(true);
    setError(null);

    try {
      await clientApi(`/api/jobs/${jobId}/costs`, {
        method: "POST",
        body: JSON.stringify({
          type,
          description: description.trim(),
          amountPence,
          date,
          category: category.trim() || undefined,
          notes: notes.trim() || undefined,
          assetId: type === "EQUIPMENT" && assetId ? assetId : undefined,
        }),
      });
      onSaved();
    } catch (e) {
      setError(errorMessage(e, "Failed to add cost entry"));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" role="dialog" aria-modal="true" aria-label="Add cost entry">
      <div className="w-full max-w-lg rounded-xl bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <h2 className="text-lg font-semibold text-slate-900">Add cost entry</h2>
          <button type="button" onClick={onClose} className="flex size-11 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-700" aria-label="Close">
            <X className="size-5" />
          </button>
        </div>

        <form onSubmit={(e) => void handleSubmit(e)} className="px-6 py-4">
          {error && (
            <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
          )}

          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Type" htmlFor="type">
              <Select id="type" value={type} onChange={(e) => setType(e.target.value)}>
                {COST_TYPES.map((ct) => (
                  <option key={ct.value} value={ct.value}>{ct.label}</option>
                ))}
              </Select>
            </Field>
            <Field label="Amount (£)" htmlFor="amount">
              <Input id="amount" type="number" step="0.01" min="0.01" required placeholder="0.00" value={amount} onChange={(e) => setAmount(e.target.value)} />
            </Field>
          </div>

          <Field label="Description" htmlFor="description" className="mt-3">
            <Input id="description" required placeholder="What was this cost for?" value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>

          <div className="grid gap-3 sm:grid-cols-2 mt-3">
            <Field label="Date" htmlFor="date">
              <Input id="date" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
            </Field>
            <Field label="Category (optional)" htmlFor="category">
              <Input id="category" placeholder="e.g. Drywall" value={category} onChange={(e) => setCategory(e.target.value)} />
            </Field>
          </div>

          <Field label="Notes (optional)" htmlFor="notes" className="mt-3">
            <Textarea id="notes" rows={2} placeholder="Any additional notes" value={notes} onChange={(e) => setNotes(e.target.value)} />
          </Field>

          {type === "EQUIPMENT" && availableAssets.length > 0 && (
            <Field label="Link to asset (optional)" htmlFor="assetId" className="mt-3">
              <Select id="assetId" value={assetId} onChange={(e) => setAssetId(e.target.value)}>
                <option value="">None</option>
                {availableAssets.map((a) => (
                  <option key={a.id} value={a.id}>{a.name}</option>
                ))}
              </Select>
            </Field>
          )}

          <div className="mt-6 flex justify-end gap-3">
            <Button type="button" variant="secondary" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={saving}>{saving ? "Adding…" : "Add cost"}</Button>
          </div>
        </form>
      </div>
    </div>
  );
}
