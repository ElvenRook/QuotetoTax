"use client";

import { memo, useCallback, useEffect, useRef, useState } from "react";
import { Plus, Trash2, Sparkles, Check, ChevronDown, ChevronRight } from "lucide-react";
import type { LineItemCategory } from "@prisma/client";
import type { LineItemDto } from "@/server/quotations";
import { CATEGORY_LABELS, CATEGORY_OPTIONS } from "@/lib/calc/types";
import { formatPenceAsGBP, mulHoursPrice, mulQtyPrice } from "@/lib/money";
import { Button } from "@/components/ui/Button";
import { Input, Select, MoneyInput, PercentInput } from "@/components/ui/inputs";
import { cn } from "@/lib/cn";
import type { SpecAttribute } from "@/lib/spec";

const UNITS = ["", "hrs", "day", "m", "m²", "m³", "kg", "no.", "unit", "call-out", "miles"] as const;

const COLLAPSE_THRESHOLD = 5;

/** HMRC-style default rate (45p/mile) shown when adding a mileage line — editable. */
const DEFAULT_MILEAGE_RATE_PENCE = 45;

export function newItem(category: LineItemCategory, sortOrder: number): LineItemDto {
  const isMileage = category === "MILEAGE";
  return {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    category,
    description: "",
    quantity: 1,
    unit: category === "LABOUR" ? "hrs" : isMileage ? "miles" : "unit",
    unitCostPence: isMileage ? DEFAULT_MILEAGE_RATE_PENCE : null,
    labourHours: null,
    labourRatePencePerHour: null,
    markupBp: null,
    sortOrder,
    isManual: true,
    isAiSuggested: false,
    isConfirmed: true,
    subtotalPence: null,
    totalPence: null,
    attributes: [],
  };
}

function previewAmount(it: LineItemDto): number {
  if (it.category === "LABOUR" && it.labourHours !== null && it.labourHours !== undefined && it.labourRatePencePerHour !== null && it.labourRatePencePerHour !== undefined) {
    return mulHoursPrice(it.labourHours, it.labourRatePencePerHour);
  }
  return mulQtyPrice(it.quantity, it.unitCostPence ?? 0);
}

export function LineItemsEditor({
  items,
  onChange,
}: {
  items: LineItemDto[];
  onChange: (items: LineItemDto[]) => void;
}) {
  const itemsRef = useRef(items);
  useEffect(() => {
    itemsRef.current = items;
  });

  const [expanded, setExpanded] = useState<Set<string>>(() => new Set(items.map((it) => it.id)));

  const patchItem = useCallback(
    (id: string, patch: Partial<LineItemDto>) => {
      onChange(itemsRef.current.map((it) => (it.id === id ? { ...it, ...patch } : it)));
    },
    [onChange],
  );
  const removeItem = useCallback(
    (id: string) => {
      onChange(itemsRef.current.filter((it) => it.id !== id));
    },
    [onChange],
  );
  const addItem = useCallback(
    (category: LineItemCategory) => {
      const len = itemsRef.current.length;
      const it = newItem(category, len);
      setExpanded((prev) => new Set(prev).add(it.id));
      onChange([...itemsRef.current, it]);
    },
    [onChange],
  );

  const toggleItem = useCallback((id: string) => {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }, []);

  const expandAll = useCallback(() => setExpanded(new Set(itemsRef.current.map((it) => it.id))), []);
  const collapseAll = useCallback(() => setExpanded(new Set()), []);

  const allExpanded = items.length > 0 && expanded.size >= items.length;
  const showToolbar = items.length >= COLLAPSE_THRESHOLD;

  return (
    <div className="space-y-2" data-testid="line-items-editor">
      {showToolbar ? (
        <div className="flex items-center justify-end pb-1">
          <button
            type="button"
            onClick={allExpanded ? collapseAll : expandAll}
            className="rounded-md px-2 py-1 text-xs font-medium text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-700"
          >
            {allExpanded ? "Collapse all" : "Expand all"}
          </button>
        </div>
      ) : null}
      {items.map((it) => (
        <LineItemRow
          key={it.id}
          item={it}
          onPatch={patchItem}
          onRemove={removeItem}
          open={expanded.has(it.id)}
          onToggleOpen={toggleItem}
        />
      ))}
      <AddLine onAdd={addItem} />
    </div>
  );
}

const LineItemRow = memo(function LineItemRow({
  item: it,
  onPatch,
  onRemove,
  open,
  onToggleOpen,
}: {
  item: LineItemDto;
  onPatch: (id: string, patch: Partial<LineItemDto>) => void;
  onRemove: (id: string) => void;
  open: boolean;
  onToggleOpen: (id: string) => void;
}) {
  const isLabour = it.category === "LABOUR";
  const isMileage = it.category === "MILEAGE";
  const amount = previewAmount(it);

  return (
    <div
      className={cn(
        "rounded-lg border border-slate-200",
        open ? "p-4" : "px-3 py-2.5",
        it.isAiSuggested && "border-dashed border-blue-300 bg-blue-50/50",
      )}
    >
      {open ? (
        <>
          {it.isAiSuggested ? (
            <div className="mb-3 flex items-start justify-between gap-2">
              <p className="flex items-center gap-1.5 text-xs font-medium text-blue-700">
                <Sparkles className="size-3.5 shrink-0" aria-hidden /> AI-suggested — review the figures before sending.
              </p>
              {it.isConfirmed ? (
                <button
                  type="button"
                  onClick={() => onPatch(it.id, { isConfirmed: false })}
                  className="flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
                >
                  <Check className="size-3.5" aria-hidden /> Confirmed — un-confirm
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onPatch(it.id, { isConfirmed: true })}
                  className="flex shrink-0 items-center gap-1 rounded-full border border-blue-200 bg-white px-2 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
                  aria-label={`Confirm ${it.description || "this line item"} for the quotation`}
                >
                  <Check className="size-3.5" aria-hidden /> Confirm for quotation
                </button>
              )}
            </div>
          ) : null}

          <div className="grid gap-2 md:grid-cols-12 md:items-center">
            <Select
              aria-label="Category"
              value={it.category}
              onChange={(e) => {
                const next = e.target.value as LineItemCategory;
                // Keep the unit sensible when moving in/out of mileage.
                if (next === "MILEAGE") onPatch(it.id, { category: next, unit: "miles" });
                else onPatch(it.id, { category: next, ...(it.unit === "miles" ? { unit: "unit" } : {}) });
              }}
              className="md:col-span-3"
            >
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {CATEGORY_LABELS[c]}
                </option>
              ))}
            </Select>
            <Input
              aria-label="Description"
              placeholder={isLabour ? "What work is this for?" : "What is this for?"}
              value={it.description}
              onChange={(e) => onPatch(it.id, { description: e.target.value })}
              className="md:col-span-7"
            />
            <div className="flex items-center justify-end gap-1 md:col-span-2">
              <button
                type="button"
                onClick={() => onToggleOpen(it.id)}
                aria-label="Collapse item"
                className="flex size-11 shrink-0 items-center justify-center rounded text-slate-500 dark:text-zinc-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <ChevronDown className="size-4" aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => onRemove(it.id)}
                className="flex size-11 shrink-0 items-center justify-center rounded text-red-500 hover:bg-red-50"
                aria-label={`Remove ${it.description || "this line item"}`}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </div>
          </div>

          <div className="mt-2 grid gap-2 md:grid-cols-12">
            {isLabour ? (
              <>
                <NumericInput
                  ariaLabel="Hours"
                  value={it.labourHours}
                  onValue={(n) => onPatch(it.id, { labourHours: n })}
                  placeholder="hrs"
                  className="md:col-span-3"
                />
                <MoneyInput
                  aria-label="Hourly rate"
                  valuePence={it.labourRatePencePerHour}
                  onChange={(p) => onPatch(it.id, { labourRatePencePerHour: p })}
                  placeholder="rate £/hr"
                  className="md:col-span-9"
                />
              </>
            ) : isMileage ? (
              <>
                <NumericInput
                  ariaLabel="Miles"
                  value={it.quantity}
                  onValue={(n) => onPatch(it.id, { quantity: n })}
                  placeholder="miles"
                  className="md:col-span-4"
                />
                <MoneyInput
                  aria-label="Rate per mile"
                  valuePence={it.unitCostPence}
                  onChange={(p) => onPatch(it.id, { unitCostPence: p })}
                  placeholder="£ per mile"
                  className="md:col-span-8"
                />
                <p className="md:col-span-12 text-xs text-text-muted dark:text-zinc-400">
                  Miles × rate per mile (default 45p — HMRC reference rate). Charging travel time? Add it as Labour hours instead.
                </p>
              </>
            ) : (
              <>
                <NumericInput
                  ariaLabel="Quantity"
                  value={it.quantity}
                  onValue={(n) => onPatch(it.id, { quantity: n })}
                  placeholder="qty"
                  className="md:col-span-2"
                />
                <Select
                  aria-label="Unit"
                  value={it.unit}
                  onChange={(e) => onPatch(it.id, { unit: e.target.value })}
                  className="md:col-span-2"
                >
                  {UNITS.map((u) => (
                    <option key={u} value={u}>
                      {u || "unit"}
                    </option>
                  ))}
                </Select>
                <MoneyInput
                  aria-label="Unit cost"
                  valuePence={it.unitCostPence}
                  onChange={(p) => onPatch(it.id, { unitCostPence: p })}
                  placeholder="£ each"
                  className="md:col-span-8"
                />
              </>
            )}
          </div>

<div className="mt-3 flex items-center justify-between gap-2 border-t border-slate-100 pt-3">
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => onPatch(it.id, { markupBp: it.markupBp !== null ? null : 0 })}
                  className={cn(
                    "flex min-h-11 items-center rounded px-2 font-medium",
                    it.markupBp !== null ? "bg-primary-50 text-primary-700 dark:text-primary-400" : "text-slate-500 dark:text-zinc-400 hover:text-slate-600",
                  )}
                >
                  {it.markupBp !== null ? `markup ${(it.markupBp / 100).toFixed(it.markupBp % 100 === 0 ? 0 : 2)}%` : "+ markup"}
                </button>
                {it.markupBp !== null ? (
                  <PercentInput
                    valueBp={it.markupBp}
                    onChange={(bp) => onPatch(it.id, { markupBp: bp === null ? null : Math.max(0, bp) })}
                    className="w-24 text-xs"
                    aria-label="Markup percentage"
                  />
                ) : null}
              </div>
              <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                {formatPenceAsGBP(amount)}
                {it.markupBp ? (
                  <span className="ml-1 text-xs font-normal text-slate-500 dark:text-zinc-400">
                    +{formatPenceAsGBP(Math.round((amount * (it.markupBp ?? 0)) / 10000))}
                  </span>
                ) : null}
              </p>
            </div>

            <AttributesEditor
              attributes={it.attributes}
              onChange={(attributes) => onPatch(it.id, { attributes })}
            />
        </>
      ) : (
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => onToggleOpen(it.id)}
            aria-expanded={false}
            aria-label={`Edit ${it.description || "this line item"}`}
            className="flex min-w-0 flex-1 items-center gap-3 text-left"
          >
            <ChevronRight className="size-4 shrink-0 text-slate-500 dark:text-zinc-400" aria-hidden />
            <span className="w-20 shrink-0 truncate text-xs font-medium text-slate-500 dark:text-zinc-400 sm:w-32">{CATEGORY_LABELS[it.category]}</span>
            <span className="min-w-0 flex-1 truncate text-sm text-slate-800 dark:text-zinc-200">{it.description || "Untitled item"}</span>
          </button>
          {it.isAiSuggested ? (
            it.isConfirmed ? (
              <button
                type="button"
                onClick={() => onPatch(it.id, { isConfirmed: false })}
                className="flex shrink-0 items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 hover:bg-emerald-100"
              >
                <Check className="size-3.5" aria-hidden /> Confirmed
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onPatch(it.id, { isConfirmed: true })}
                className="flex shrink-0 items-center gap-1 rounded-full border border-blue-200 bg-white px-2 py-0.5 text-xs font-medium text-blue-700 hover:bg-blue-50"
                aria-label={`Confirm ${it.description || "this line item"} for the quotation`}
              >
                <Check className="size-3.5" aria-hidden /> Confirm
              </button>
            )
          ) : null}
          <span className="shrink-0 text-sm font-medium text-slate-700 dark:text-zinc-300">{formatPenceAsGBP(amount)}</span>
          <button
            type="button"
            onClick={() => onRemove(it.id)}
            className="flex size-11 shrink-0 items-center justify-center rounded text-red-500 hover:bg-red-50"
            aria-label={`Remove ${it.description || "this line item"}`}
          >
            <Trash2 className="size-4" aria-hidden />
          </button>
        </div>
      )}
    </div>
  );
});

function AddLine({ onAdd }: { onAdd: (c: LineItemCategory) => void }) {
  const [cat, setCat] = useState<LineItemCategory>("MATERIAL");
  return (
    <div className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2.5">
      <Select aria-label="New line item category" value={cat} onChange={(e) => setCat(e.target.value as LineItemCategory)}>
        {CATEGORY_OPTIONS.map((c) => (
          <option key={c} value={c}>
            {CATEGORY_LABELS[c]}
          </option>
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
          className="flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary-700 dark:text-primary-400 hover:bg-primary-50"
        >
          <Plus className="size-3.5" aria-hidden /> Add detail (e.g. Circuits, Points, Cable length)
        </button>
      </div>
    );
  }

  return (
    <div className="mt-3 border-t border-slate-100 pt-3">
      <p className="mb-2 text-xs font-medium uppercase tracking-wide text-slate-500 dark:text-zinc-400">Details</p>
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
        className="mt-2 flex min-h-11 items-center gap-1 rounded-md px-2 text-xs font-medium text-primary-700 dark:text-primary-400 hover:bg-primary-50"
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
