"use client";

import { memo, useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2, ChevronDown, ChevronRight } from "lucide-react";
import type { LineItemCategory, RecurringFrequency } from "@prisma/client";
import { CATEGORY_LABELS, CATEGORY_OPTIONS } from "@/lib/calc/types";
import { Card } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Textarea, MoneyInput, PercentInput, Select } from "@/components/ui/inputs";
import { ClientPicker, type PickableClient } from "@/components/quote/ClientPicker";
import { clientApi, errorMessage } from "@/lib/client-api";
import { cn } from "@/lib/cn";
import type { SpecAttribute } from "@/lib/spec";

const UNITS = ["", "hrs", "day", "m", "m²", "m³", "kg", "no.", "unit", "call-out"] as const;

interface DraftLine {
  category: LineItemCategory;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number | null;
  labourHours: number | null;
  labourRatePencePerHour: number | null;
  markupBp: number | null;
  vatRateBp: number;
  attributes: SpecAttribute[];
}

const emptyLine = (category: LineItemCategory = "MATERIAL"): DraftLine => ({
  category,
  description: "",
  quantity: 1,
  unit: category === "LABOUR" ? "hrs" : "unit",
  unitCostPence: null,
  labourHours: null,
  labourRatePencePerHour: null,
  markupBp: null,
  vatRateBp: 2000,
  attributes: [],
});

export function NewRecurringInvoicePage() {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [frequency, setFrequency] = useState<RecurringFrequency>("MONTHLY");
  const [interval, setInterval] = useState(1);
  const [dayOfMonth, setDayOfMonth] = useState<number | "">("");
  const [startAt, setStartAt] = useState(() => new Date().toISOString().substring(0, 10));
  const [endAfterCount, setEndAfterCount] = useState<number | "">("");
  const [lineItems, setLineItems] = useState<DraftLine[]>([emptyLine()]);
  const [client, setClient] = useState<PickableClient | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const updateLine = useCallback((i: number, patch: Partial<DraftLine>) => {
    setLineItems((prev) => prev.map((li, idx) => (idx === i ? { ...li, ...patch } : li)));
  }, []);

  const removeLine = useCallback((i: number) => {
    setLineItems((prev) => prev.filter((_, idx) => idx !== i));
  }, []);

  const addLine = useCallback((category: LineItemCategory) => {
    setLineItems((prev) => [...prev, emptyLine(category)]);
  }, []);

  async function create() {
    setSaving(true);
    setError(null);
    try {
      const data = await clientApi<{ recurring: { id: string } }>("/api/recurring-invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: title || "Recurring invoice",
          clientId: client?.id ?? null,
          description: description || undefined,
          frequency,
          interval: interval || 1,
          dayOfMonth: dayOfMonth || undefined,
          startAt,
          endAfterCount: endAfterCount || undefined,
          lineItems: lineItems.filter((li) => li.description).map((li) => ({
            category: li.category,
            description: li.description,
            quantity: li.quantity,
            unit: li.unit,
            unitCostPence: li.unitCostPence,
            labourHours: li.labourHours,
            labourRatePencePerHour: li.labourRatePencePerHour,
            markupBp: li.markupBp,
            vatRateBp: li.vatRateBp,
            attributesJson: li.attributes.length > 0 ? JSON.stringify(li.attributes) : undefined,
          })),
        }),
      });
      router.push(`/recurring-invoices/${data.recurring.id}`);
    } catch (e) {
      setError(errorMessage(e, "Failed to create recurring invoice"));
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-xl font-bold text-slate-900">New recurring invoice</h1>

      {error ? (
        <Card className="border-red-200 bg-red-50 p-4 text-sm text-red-700">{error}</Card>
      ) : null}

      <Card className="p-6">
        <Field label="Client" optional>
          <ClientPicker value={client} onSelect={setClient} onClear={() => setClient(null)} />
        </Field>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Title" className="sm:col-span-2">
            <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Monthly maintenance — Acme" />
          </Field>
          <Field label="Frequency">
            <select value={frequency} onChange={(e) => setFrequency(e.target.value as RecurringFrequency)} className="h-10 w-full rounded-lg border border-slate-300 px-3 text-sm">
              <option value="WEEKLY">Weekly</option>
              <option value="MONTHLY">Monthly</option>
              <option value="QUARTERLY">Quarterly</option>
              <option value="ANNUALLY">Annually</option>
            </select>
          </Field>
          <Field label="Every">
            <Input type="number" value={interval} onChange={(e) => setInterval(Number(e.target.value) || 1)} min={1} className="w-20" />
          </Field>
          <Field label="Day of month" optional hint="1-28, or leave blank">
            <Input type="number" value={dayOfMonth} onChange={(e) => setDayOfMonth(e.target.value ? Number(e.target.value) : "")} min={1} max={28} className="w-20" />
          </Field>
          <Field label="Start date">
            <Input type="date" value={startAt} onChange={(e) => setStartAt(e.target.value)} />
          </Field>
          <Field label="End after" optional hint="Number of invoices">
            <Input type="number" value={endAfterCount} onChange={(e) => setEndAfterCount(e.target.value ? Number(e.target.value) : "")} min={1} className="w-20" />
          </Field>
        </div>
        <Field label="Description" className="mt-4">
          <Textarea value={description} onChange={(e) => setDescription(e.target.value)} rows={3} placeholder="Optional description" />
        </Field>
      </Card>

      <Card className="p-6">
        <h2 className="mb-4 text-sm font-semibold text-slate-900">Line items</h2>
        <div className="space-y-3">
          {lineItems.map((li, i) => (
            <RecurringLineItemRow
              key={i}
              item={li}
              index={i}
              onPatch={updateLine}
              onRemove={removeLine}
              canRemove={lineItems.length > 1}
            />
          ))}
        </div>
        <AddLine onAdd={addLine} />
      </Card>

      <div className="flex gap-3">
        <Button variant="secondary" onClick={() => router.back()} disabled={saving}>Cancel</Button>
        <Button onClick={create} disabled={saving}>{saving ? "Creating…" : "Create recurring invoice"}</Button>
      </div>
    </div>
  );
}

const RecurringLineItemRow = memo(function RecurringLineItemRow({
  item: it,
  index,
  onPatch,
  onRemove,
  canRemove,
}: {
  item: DraftLine;
  index: number;
  onPatch: (i: number, patch: Partial<DraftLine>) => void;
  onRemove: (i: number) => void;
  canRemove: boolean;
}) {
  const [expanded, setExpanded] = useState(true);
  const isLabour = it.category === "LABOUR";

  return (
    <div className="rounded-lg border border-slate-200 p-4">
      {/* Header row: category + description + expand/remove */}
      <div className="grid gap-2 md:grid-cols-12 md:items-center">
        <Select
          aria-label="Category"
          value={it.category}
          onChange={(e) => {
            const cat = e.target.value as LineItemCategory;
            onPatch(index, {
              category: cat,
              unit: cat === "LABOUR" ? "hrs" : it.unit,
            });
          }}
          className="md:col-span-3"
        >
          {CATEGORY_OPTIONS.map((c) => (
            <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
          ))}
        </Select>
        <Input
          aria-label="Description"
          placeholder={isLabour ? "What work is this for?" : "What is this for?"}
          value={it.description}
          onChange={(e) => onPatch(index, { description: e.target.value })}
          className="md:col-span-7"
        />
        <div className="flex items-center justify-end gap-1 md:col-span-2">
          <button
            type="button"
            onClick={() => setExpanded(!expanded)}
            aria-label={expanded ? "Collapse item" : "Expand item"}
            className="flex size-11 shrink-0 items-center justify-center rounded text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            {expanded ? <ChevronDown className="size-4" aria-hidden /> : <ChevronRight className="size-4" aria-hidden />}
          </button>
          {canRemove ? (
            <button
              type="button"
              onClick={() => onRemove(index)}
              className="flex size-11 shrink-0 items-center justify-center rounded text-red-500 hover:bg-red-50"
              aria-label={`Remove ${it.description || "this line item"}`}
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>

      {expanded ? (
        <>
          {/* Quantity / rate row */}
          <div className="mt-2 grid gap-2 md:grid-cols-12">
            {isLabour ? (
              <>
                <NumericInput
                  ariaLabel="Hours"
                  value={it.labourHours}
                  onValue={(n) => onPatch(index, { labourHours: n })}
                  placeholder="hrs"
                  className="md:col-span-3"
                />
                <MoneyInput
                  aria-label="Hourly rate"
                  valuePence={it.labourRatePencePerHour}
                  onChange={(p) => onPatch(index, { labourRatePencePerHour: p })}
                  placeholder="rate £/hr"
                  className="md:col-span-9"
                />
              </>
            ) : (
              <>
                <NumericInput
                  ariaLabel="Quantity"
                  value={it.quantity}
                  onValue={(n) => onPatch(index, { quantity: n })}
                  placeholder="qty"
                  className="md:col-span-2"
                />
                <Select
                  aria-label="Unit"
                  value={it.unit}
                  onChange={(e) => onPatch(index, { unit: e.target.value })}
                  className="md:col-span-2"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>{u || "unit"}</option>
                  ))}
                </Select>
                <MoneyInput
                  aria-label="Unit cost"
                  valuePence={it.unitCostPence}
                  onChange={(p) => onPatch(index, { unitCostPence: p })}
                  placeholder="£ each"
                  className="md:col-span-8"
                />
              </>
            )}
          </div>

          {/* Markup + VAT row */}
          <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
            <div className="flex items-center gap-2 text-xs">
              <button
                type="button"
                onClick={() => onPatch(index, { markupBp: it.markupBp !== null ? null : 0 })}
                className={cn(
                  "flex min-h-11 items-center rounded px-2 font-medium",
                  it.markupBp !== null ? "bg-primary-50 text-primary-700" : "text-slate-400 hover:text-slate-600",
                )}
              >
                {it.markupBp !== null ? `markup ${(it.markupBp / 100).toFixed(it.markupBp % 100 === 0 ? 0 : 2)}%` : "+ markup"}
              </button>
              {it.markupBp !== null ? (
                <PercentInput
                  valueBp={it.markupBp}
                  onChange={(bp) => onPatch(index, { markupBp: bp === null ? null : Math.max(0, bp) })}
                  className="w-24 text-xs"
                  aria-label="Markup percentage"
                />
              ) : null}
            </div>
            <div className="flex items-center gap-2 text-xs">
              <span className="text-slate-400">VAT</span>
              <PercentInput
                valueBp={it.vatRateBp}
                onChange={(bp) => onPatch(index, { vatRateBp: bp ?? 2000 })}
                className="w-24 text-xs"
                aria-label="VAT rate"
              />
            </div>
          </div>

          {/* Attributes */}
          <AttributesEditor
            attributes={it.attributes}
            onChange={(attributes) => onPatch(index, { attributes })}
          />
        </>
      ) : null}
    </div>
  );
});

function AddLine({ onAdd }: { onAdd: (c: LineItemCategory) => void }) {
  const [cat, setCat] = useState<LineItemCategory>("MATERIAL");
  return (
    <div className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2.5">
      <Select aria-label="New line item category" value={cat} onChange={(e) => setCat(e.target.value as LineItemCategory)}>
        {CATEGORY_OPTIONS.map((c) => (
          <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
        ))}
      </Select>
      <Button type="button" variant="secondary" size="md" onClick={() => onAdd(cat)} icon={<Plus className="size-4" aria-hidden />}>
        Add line
      </Button>
    </div>
  );
}

function AttributesEditor({
  attributes,
  onChange,
}: {
  attributes: SpecAttribute[];
  onChange: (attrs: SpecAttribute[]) => void;
}) {
  const patch = (i: number, patch: Partial<SpecAttribute>) =>
    onChange(attributes.map((a, idx) => (idx === i ? { ...a, ...patch } : a)));
  const remove = (i: number) => onChange(attributes.filter((_, idx) => idx !== i));
  const add = () => onChange([...attributes, { label: "", value: "" }]);

  if (attributes.length === 0) {
    return (
      <div className="mt-3 border-t border-slate-100 pt-3">
        <button
          type="button"
          onClick={add}
          className="flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary-700 hover:bg-primary-50"
        >
          <Plus className="size-3.5" aria-hidden /> Add detail (e.g. Circuits, Points, Cable length)
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3 border-t border-slate-100 pt-3">
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-400">Details</p>
      <div className="space-y-2">
        {attributes.map((a, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              aria-label="Detail label"
              value={a.label}
              onChange={(e) => patch(i, { label: e.target.value })}
              placeholder="Label (e.g. Points)"
              className="w-40"
            />
            <Input
              aria-label="Detail value"
              value={a.value}
              onChange={(e) => patch(i, { value: e.target.value })}
              placeholder="Value (e.g. 12)"
              className="flex-1"
            />
            <button
              type="button"
              onClick={() => remove(i)}
              aria-label={`Remove detail ${a.label || "item"}`}
              className="flex size-11 shrink-0 items-center justify-center rounded text-red-500 hover:bg-red-50"
            >
              <Trash2 className="size-4" aria-hidden />
            </button>
          </div>
        ))}
      </div>
      <button
        type="button"
        onClick={add}
        className="mt-2 flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary-700 hover:bg-primary-50"
      >
        <Plus className="size-3.5" aria-hidden /> Add detail
      </button>
    </div>
  );
}

function NumericInput({
  value,
  onValue,
  placeholder,
  ariaLabel,
  className,
}: {
  value: number | null;
  onValue: (n: number) => void;
  placeholder?: string;
  ariaLabel: string;
  className?: string;
}) {
  const [buf, setBuf] = useState<string | null>(null);
  const display = buf ?? (value === null || value === undefined ? "" : String(value));
  return (
    <Input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={ariaLabel}
      value={display}
      onFocus={(e) => setBuf(e.target.value)}
      onChange={(e) => setBuf(e.target.value)}
      onBlur={(e) => {
        const v = (buf ?? e.target.value).trim();
        if (v !== "") {
          const n = parseFloat(v);
          if (!Number.isNaN(n) && n >= 0) onValue(n);
        } else {
          onValue(0);
        }
        setBuf(null);
      }}
      placeholder={placeholder}
      className={className}
    />
  );
}
