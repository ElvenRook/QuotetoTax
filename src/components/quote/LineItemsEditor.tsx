"use client";

import { useState } from "react";
import { Plus, Trash2, Sparkles } from "lucide-react";
import type { LineItemCategory } from "@prisma/client";
import type { LineItemDto } from "@/server/quotations";
import { CATEGORY_LABELS, CATEGORY_OPTIONS } from "@/lib/calc/types";
import { formatPenceAsGBP, mulHoursPrice, mulQtyPrice, bpToPercentString } from "@/lib/money";
import { Button } from "@/components/ui/Button";
import { Input, Select, MoneyInput } from "@/components/ui/inputs";
import { cn } from "@/lib/cn";

const UNITS = ["", "hrs", "day", "m", "m²", "m³", "kg", "no.", "unit", "call-out"] as const;

export function newItem(category: LineItemCategory, sortOrder: number): LineItemDto {
  return {
    id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    category,
    description: "",
    quantity: 1,
    unit: category === "LABOUR" ? "hrs" : "unit",
    unitCostPence: null,
    labourHours: null,
    labourRatePencePerHour: null,
    markupBp: null,
    sortOrder,
    isManual: true,
    isAiSuggested: false,
    isConfirmed: true,
    subtotalPence: null,
    totalPence: null,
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
  function patchItem(id: string, patch: Partial<LineItemDto>) {
    onChange(items.map((it) => (it.id === id ? { ...it, ...patch } : it)));
  }
  function removeItem(id: string) {
    onChange(items.filter((it) => it.id !== id));
  }
  function addItem(category: LineItemCategory) {
    onChange([...items, newItem(category, items.length)]);
  }

  return (
    <div className="space-y-2" data-testid="line-items-editor">
      {items.map((it) => {
        const isLabour = it.category === "LABOUR";
        return (
          <div
            key={it.id}
            className={cn("rounded-lg border border-slate-200 p-3", it.isAiSuggested && "border-dashed border-blue-300 bg-blue-50/50")}
          >
            {it.isAiSuggested && (
              <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-blue-700">
                <Sparkles className="size-3.5" aria-hidden /> AI-suggested — review the figures before sending.
              </p>
            )}

            <div className="flex items-center gap-2">
              <Select
                aria-label="Category"
                value={it.category}
                onChange={(e) => {
                  const cat = e.target.value as LineItemCategory;
                  onChange(items.map((row) => (row.id === it.id ? { ...row, category: cat } : row)));
                }}
                className="h-10 min-h-[40px] flex-1"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>
                    {CATEGORY_LABELS[c]}
                  </option>
                ))}
              </Select>
              <button
                type="button"
                onClick={() => removeItem(it.id)}
                className="flex size-10 shrink-0 items-center justify-center rounded text-red-500 hover:bg-red-50"
                aria-label={`Remove ${it.description || "this line item"}`}
              >
                <Trash2 className="size-4" aria-hidden />
              </button>
            </div>

            <Input
              aria-label="Description"
              placeholder={isLabour ? "What work is this for?" : "What is this for?"}
              value={it.description}
              onChange={(e) => patchItem(it.id, { description: e.target.value })}
              className="mt-2"
            />

            <div className="mt-2 flex items-center gap-2">
              {isLabour ? (
                <>
                  <NumericInput
                    ariaLabel="Hours"
                    value={it.labourHours}
                    onValue={(n) => patchItem(it.id, { labourHours: n })}
                    placeholder="hrs"
                    className="w-24 shrink-0"
                  />
                  <MoneyInput
                    aria-label="Hourly rate"
                    valuePence={it.labourRatePencePerHour}
                    onChange={(p) => patchItem(it.id, { labourRatePencePerHour: p })}
                    placeholder="rate £/hr"
                    className="flex-1"
                  />
                </>
              ) : (
                <>
                  <NumericInput
                    ariaLabel="Quantity"
                    value={it.quantity}
                    onValue={(n) => patchItem(it.id, { quantity: n })}
                    placeholder="qty"
                    className="w-24 shrink-0"
                  />
                  <Select aria-label="Unit" value={it.unit} onChange={(e) => patchItem(it.id, { unit: e.target.value })} className="h-10 min-h-[40px] w-28 shrink-0">
                    {UNITS.map((u) => (
                      <option key={u} value={u}>
                        {u || "unit"}
                      </option>
                    ))}
                  </Select>
                  <MoneyInput
                    aria-label="Unit cost"
                    valuePence={it.unitCostPence}
                    onChange={(p) => patchItem(it.id, { unitCostPence: p })}
                    placeholder="£ each"
                    className="flex-1"
                  />
                </>
              )}
            </div>

            <div className="mt-2 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 text-xs">
                <button
                  type="button"
                  onClick={() => patchItem(it.id, { markupBp: it.markupBp !== null ? null : 0 })}
                  className={cn(
                    "rounded px-1.5 py-0.5 font-medium",
                    it.markupBp !== null ? "bg-primary-50 text-primary-700" : "text-slate-400 hover:text-slate-600",
                  )}
                >
                  {it.markupBp !== null ? `markup ${(it.markupBp / 100).toFixed(it.markupBp % 100 === 0 ? 0 : 2)}%` : "+ markup"}
                </button>
                {it.markupBp !== null && (
                  <Input
                    type="number"
                    min={0}
                    inputMode="decimal"
                    value={bpToPercentString(it.markupBp)}
                    onChange={(e) => {
                      const n = parseFloat(e.target.value);
                      if (!Number.isNaN(n) && n >= 0) patchItem(it.id, { markupBp: Math.round(n * 100) });
                    }}
                    className="h-8 w-20 text-xs"
                    aria-label="Markup percentage"
                  />
                )}
              </div>
              <p className="text-sm font-medium text-slate-700">
                {formatPenceAsGBP(previewAmount(it))}
                {it.markupBp ? (
                  <span className="ml-1 text-xs font-normal text-slate-400">
                    +{formatPenceAsGBP(Math.round((previewAmount(it) * (it.markupBp ?? 0)) / 10000))}
                  </span>
                ) : null}
              </p>
            </div>
          </div>
        );
      })}

      <AddLine onAdd={addItem} />
    </div>
  );
}

function AddLine({ onAdd }: { onAdd: (c: LineItemCategory) => void }) {
  const [cat, setCat] = useState<LineItemCategory>("MATERIAL");
  return (
    <div className="mt-3 flex items-center gap-2 rounded-lg border border-dashed border-slate-300 px-3 py-2.5">
      <Select aria-label="New line item category" value={cat} onChange={(e) => setCat(e.target.value as LineItemCategory)} className="h-10 min-h-[40px]">
        {CATEGORY_OPTIONS.map((c) => (
          <option key={c} value={c}>
            {CATEGORY_LABELS[c]}
          </option>
        ))}
      </Select>
      <Button type="button" variant="secondary" size="sm" onClick={() => onAdd(cat)} icon={<Plus className="size-4" aria-hidden />}>
        Add line
      </Button>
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
  return (
    <Input
      type="number"
      min={0}
      inputMode="decimal"
      aria-label={ariaLabel}
      value={value === null ? "" : value}
      onChange={(e) => {
        const v = e.target.value;
        if (v === "") {
          onValue(0);
        } else {
          const n = parseFloat(v);
          if (!Number.isNaN(n) && n >= 0) onValue(n);
        }
      }}
      placeholder={placeholder}
      className={className}
    />
  );
}