"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save, Loader2, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select, MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { penceToInputString } from "@/lib/money";
import { CATEGORY_LABELS, CATEGORY_OPTIONS } from "@/lib/calc/types";
import type { LineItemCategory } from "@prisma/client";

interface Supplier {
  id: string;
  name: string;
}

interface LineItem {
  id: string;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number;
  taxRateBp: number;
  category: LineItemCategory;
  notes: string;
}

const UNITS = ["", "unit", "hrs", "day", "m", "m²", "m³", "kg", "no.", "call-out", "box", "pack"] as const;

function newLineItem(): LineItem {
  return {
    id: `po-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
    description: "",
    quantity: 1,
    unit: "unit",
    unitCostPence: 0,
    taxRateBp: 2000,
    category: "MATERIAL",
    notes: "",
  };
}

export function NewPoForm() {
  const router = useRouter();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [vatRateBp, setVatRateBp] = useState(2000);
  const [form, setForm] = useState({
    supplierId: "",
    requiredDate: "",
    expectedDate: "",
    deliveryAddress: "",
    notes: "",
  });
  const [lineItems, setLineItems] = useState<LineItem[]>([newLineItem()]);

  useEffect(() => {
    (async () => {
      try {
        const [suppliersData, businessData] = await Promise.all([
          clientApi<Supplier[]>("/api/suppliers").catch(() => []),
          clientApi("/api/business").catch(() => ({} as Record<string, unknown>)),
        ]);
        setSuppliers(suppliersData);
        const bizData = businessData as Record<string, unknown>;
        const settings = bizData.settings as { vatRateBp?: number } | undefined;
        if (settings?.vatRateBp) {
          setVatRateBp(settings.vatRateBp);
        }
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const handleSave = useCallback(async () => {
    const validItems = lineItems.filter(li => li.description.trim());
    if (validItems.length === 0) {
      setError("Add at least one line item with a description");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const data = await clientApi<{ id: string }>("/api/purchase-orders", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          supplierId: form.supplierId || null,
          requiredDate: form.requiredDate || null,
          expectedDate: form.expectedDate || null,
          deliveryAddress: form.deliveryAddress || null,
          notes: form.notes || null,
          lineItems: validItems.map(li => ({
            description: li.description,
            quantity: li.quantity,
            unit: li.unit,
            unitCostPence: li.unitCostPence,
            taxRateBp: li.taxRateBp,
            category: li.category,
            notes: li.notes || null,
          })),
        }),
      });
      router.push(`/purchase-orders/${data.id}`);
    } catch (e) {
      setError(errorMessage(e, "Failed to create purchase order"));
    } finally {
      setSaving(false);
    }
  }, [form, lineItems, router]);

  const addLineItem = useCallback(() => {
    setLineItems(prev => [...prev, newLineItem()]);
  }, []);

  const updateLineItem = useCallback((id: string, field: keyof LineItem, value: unknown) => {
    setLineItems(prev => prev.map(li => li.id === id ? { ...li, [field]: value } : li));
  }, []);

  const removeLineItem = useCallback((id: string) => {
    setLineItems(prev => prev.filter(li => li.id !== id));
  }, []);

  const subtotal = lineItems.reduce((sum, li) => sum + Math.round(li.unitCostPence * li.quantity), 0);
  const vat = Math.round(subtotal * vatRateBp / 10000);
  const total = subtotal + vat;

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="size-6 animate-spin text-slate-500 dark:text-zinc-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => router.push("/purchase-orders")} icon={<ArrowLeft className="size-4" />}>
          Back
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-zinc-100">New Purchase Order</h1>
        </div>
        <Button onClick={handleSave} loading={saving} icon={saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}>
          Create PO
        </Button>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Order details */}
      <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
        <h3 className="font-medium text-slate-900 dark:text-zinc-100">Order Details</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Supplier</label>
            <Select
              value={form.supplierId}
              onChange={(e) => setForm(prev => ({ ...prev, supplierId: e.target.value }))}
            >
              <option value="">No supplier</option>
              {suppliers.map(s => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </Select>
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Required date</label>
            <Input
              type="date"
              value={form.requiredDate}
              onChange={(e) => setForm(prev => ({ ...prev, requiredDate: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Expected date</label>
            <Input
              type="date"
              value={form.expectedDate}
              onChange={(e) => setForm(prev => ({ ...prev, expectedDate: e.target.value }))}
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Delivery address</label>
            <Input
              value={form.deliveryAddress}
              onChange={(e) => setForm(prev => ({ ...prev, deliveryAddress: e.target.value }))}
              placeholder="Site address for delivery"
            />
          </div>
        </div>
      </div>

      {/* Line items */}
      <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
        <div className="flex items-center justify-between">
          <h3 className="font-medium text-slate-900 dark:text-zinc-100">Line Items</h3>
          <Button variant="secondary" size="sm" onClick={addLineItem} icon={<Plus className="size-4" />}>
            Add item
          </Button>
        </div>

        {/* Column headers */}
        <div className="hidden sm:grid sm:grid-cols-[1fr,100px,80px,110px,90px,auto] sm:gap-2 sm:px-1">
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Description</span>
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Unit cost</span>
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 text-right">Qty</span>
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Category</span>
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Unit</span>
          <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 text-right">Total</span>
        </div>

        <div className="space-y-3">
          {lineItems.map((li) => (
            <div key={li.id} className="space-y-2 rounded-lg border border-slate-100 p-3 dark:border-zinc-800 sm:grid sm:grid-cols-[1fr,100px,80px,110px,90px,auto] sm:items-center sm:gap-2 sm:space-y-0 sm:p-0 sm:border-0">
              {/* Description */}
              <Input
                value={li.description}
                onChange={(e) => updateLineItem(li.id, "description", e.target.value)}
                placeholder="Item description"
                aria-label="Description"
              />

              {/* Unit cost (MoneyInput) */}
              <MoneyInput
                valuePence={li.unitCostPence}
                onChange={(pence) => updateLineItem(li.id, "unitCostPence", pence ?? 0)}
                aria-label="Unit cost"
              />

              {/* Quantity */}
              <Input
                type="number"
                value={li.quantity}
                onChange={(e) => updateLineItem(li.id, "quantity", parseFloat(e.target.value) || 0)}
                placeholder="Qty"
                className="text-right"
                aria-label="Quantity"
                min={0}
              />

              {/* Category */}
              <Select
                value={li.category}
                onChange={(e) => updateLineItem(li.id, "category", e.target.value as LineItemCategory)}
                aria-label="Category"
              >
                {CATEGORY_OPTIONS.map((c) => (
                  <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                ))}
              </Select>

              {/* Unit */}
              <Select
                value={li.unit}
                onChange={(e) => updateLineItem(li.id, "unit", e.target.value)}
                aria-label="Unit"
              >
                {UNITS.map((u) => (
                  <option key={u} value={u}>{u || "—"}</option>
                ))}
              </Select>

              {/* Total + delete */}
              <div className="flex items-center justify-between gap-2 sm:justify-end">
                <span className="text-sm tabular-nums text-slate-700 dark:text-zinc-300 sm:min-w-[80px] sm:text-right">
                  {penceToInputString(Math.round(li.unitCostPence * li.quantity))}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => removeLineItem(li.id)}
                  className="h-8 w-8 shrink-0 p-0"
                  disabled={lineItems.length <= 1}
                  aria-label={`Remove line item: ${li.description || "unnamed"}`}
                >
                  <Trash2 className="size-4 text-red-500" />
                </Button>
              </div>
            </div>
          ))}
        </div>

        {/* Totals */}
        <div className="border-t border-slate-200 pt-3 dark:border-zinc-700">
          <div className="flex justify-between text-sm">
            <span className="text-slate-500 dark:text-zinc-400">Subtotal</span>
            <span className="tabular-nums text-slate-900 dark:text-zinc-100">{penceToInputString(subtotal)}</span>
          </div>
          <div className="flex justify-between text-sm">
            <span className="text-slate-500 dark:text-zinc-400">VAT ({(vatRateBp / 100).toFixed(1)}%)</span>
            <span className="tabular-nums text-slate-900 dark:text-zinc-100">{penceToInputString(vat)}</span>
          </div>
          <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold dark:border-zinc-700">
            <span className="text-slate-900 dark:text-zinc-100">Total</span>
            <span className="tabular-nums text-slate-900 dark:text-zinc-100">{penceToInputString(total)}</span>
          </div>
        </div>
      </div>

      {/* Notes */}
      <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
        <h3 className="font-medium text-slate-900 dark:text-zinc-100">Notes</h3>
        <textarea
          value={form.notes}
          onChange={(e) => setForm(prev => ({ ...prev, notes: e.target.value }))}
          rows={3}
          className="w-full rounded-lg border border-slate-500 px-3 py-2 text-sm dark:border-zinc-500 dark:bg-zinc-800"
          placeholder="Internal notes about this PO..."
        />
      </div>
    </div>
  );
}

