"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Plus, Trash2, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Textarea, Select, MoneyInput } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";

interface Supplier {
  id: string;
  name: string;
}

interface LineItem {
  key: string;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number;
  vatRateBp: number;
  totalPence: number;
  category: string;
  notes: string;
}

let nextKey = 1;
function makeLineItem(): LineItem {
  return {
    key: `li-${nextKey++}`,
    description: "",
    quantity: 1,
    unit: "",
    unitCostPence: 0,
    vatRateBp: 2000,
    totalPence: 0,
    category: "",
    notes: "",
  };
}

function recalcLineItem(li: LineItem): LineItem {
  const qty = Math.max(0, li.quantity);
  const total = Math.round(qty * li.unitCostPence);
  return { ...li, totalPence: total };
}

export function NewSupplierBillForm() {
  const router = useRouter();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loadingSuppliers, setLoadingSuppliers] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const [supplierId, setSupplierId] = useState<string>("");
  const [billNumber, setBillNumber] = useState("");
  const [status, setStatus] = useState<string>("RECEIVED");
  const [dateIssued, setDateIssued] = useState(() => new Date().toISOString().slice(0, 10));
  const [isVatRegistered, setIsVatRegistered] = useState(true);
  const [supplierVatNumber, setSupplierVatNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [lineItems, setLineItems] = useState<LineItem[]>(() => [makeLineItem()]);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const data = await clientApi<Supplier[]>("/api/suppliers", { signal: controller.signal });
        setSuppliers(data);
      } catch {
        // Non-fatal — user can still create bill without a supplier
      } finally {
        setLoadingSuppliers(false);
      }
    })();
    return () => controller.abort();
  }, []);

  const updateLineItem = useCallback((key: string, patch: Partial<LineItem>) => {
    setLineItems(prev =>
      prev.map(li => {
        if (li.key !== key) return li;
        const updated = recalcLineItem({ ...li, ...patch });
        return updated;
      })
    );
  }, []);

  const removeLineItem = useCallback((key: string) => {
    setLineItems(prev => prev.length <= 1 ? prev : prev.filter(li => li.key !== key));
  }, []);

  const subtotalPence = lineItems.reduce((sum, li) => sum + li.totalPence, 0);
  const vatAmountPence = lineItems.reduce((sum, li) => {
    return sum + Math.round(li.totalPence * li.vatRateBp / 10000);
  }, 0);
  const totalPence = subtotalPence + vatAmountPence;

  const handleSubmit = useCallback(async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const errors: Record<string, string> = {};
    if (!billNumber.trim()) errors.billNumber = "Bill number is required";
    if (!dateIssued) errors.dateIssued = "Date issued is required";
    const validItems = lineItems.filter(li => li.description.trim());
    if (validItems.length === 0) errors.lineItems = "At least one line item with a description is required";
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }

    setSaving(true);
    try {
      const payload = {
        supplierId: supplierId || null,
        billNumber: billNumber.trim(),
        status,
        supplierVatNumber: supplierVatNumber || null,
        isVatRegistered,
        dateIssued: new Date(dateIssued).toISOString(),
        subtotalPence,
        vatAmountPence,
        totalPence,
        notes: notes || null,
        lineItems: validItems.map(li => ({
          description: li.description.trim(),
          quantity: li.quantity,
          unit: li.unit || undefined,
          unitCostPence: li.unitCostPence,
          vatRateBp: li.vatRateBp,
          totalPence: li.totalPence,
          category: li.category || undefined,
          notes: li.notes || undefined,
        })),
      };
      const bill = await clientApi<{ id: string }>("/api/supplier-bills", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      router.push(`/supplier-bills/${bill.id}`);
    } catch (e) {
      setError(errorMessage(e, "Failed to create bill"));
    } finally {
      setSaving(false);
    }
  }, [billNumber, status, supplierId, supplierVatNumber, isVatRegistered, dateIssued, notes, lineItems, subtotalPence, vatAmountPence, totalPence, router]);

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Back link */}
      <button
        onClick={() => router.back()}
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
      >
        <ArrowLeft className="size-4" /> Back to bills
      </button>

      <h1 className="text-2xl font-bold text-slate-900 dark:text-zinc-100">New Supplier Bill</h1>

      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Bill details */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold text-slate-800 dark:text-zinc-200">Bill Details</h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Bill number" htmlFor="billNumber" error={fieldErrors.billNumber}>
              <Input
                id="billNumber"
                value={billNumber}
                onChange={e => setBillNumber(e.target.value)}
                placeholder="e.g. BILL-001"
              />
            </Field>

            <Field label="Status" htmlFor="status">
              <Select id="status" value={status} onChange={e => setStatus(e.target.value)}>
                <option value="DRAFT">Draft</option>
                <option value="RECEIVED">Received</option>
                <option value="VERIFIED">Verified</option>
                <option value="PAID">Paid</option>
              </Select>
            </Field>

            <Field label="Date issued" htmlFor="dateIssued" error={fieldErrors.dateIssued}>
              <Input
                id="dateIssued"
                type="date"
                value={dateIssued}
                onChange={e => setDateIssued(e.target.value)}
              />
            </Field>

            <Field label="Supplier" htmlFor="supplierId" optional>
              <Select
                id="supplierId"
                value={supplierId}
                onChange={e => setSupplierId(e.target.value)}
                disabled={loadingSuppliers}
              >
                <option value="">No supplier</option>
                {suppliers.map(s => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </Select>
            </Field>

            <Field label="Supplier VAT number" htmlFor="supplierVatNumber" optional>
              <Input
                id="supplierVatNumber"
                value={supplierVatNumber}
                onChange={e => setSupplierVatNumber(e.target.value)}
                placeholder="GB 123 4567 89"
              />
            </Field>

            <Field label="VAT registered" htmlFor="isVatRegistered">
              <Select
                id="isVatRegistered"
                value={isVatRegistered ? "yes" : "no"}
                onChange={e => setIsVatRegistered(e.target.value === "yes")}
              >
                <option value="yes">Yes</option>
                <option value="no">No</option>
              </Select>
            </Field>
          </div>

          <Field label="Notes" htmlFor="notes" optional>
            <Textarea
              id="notes"
              value={notes}
              onChange={e => setNotes(e.target.value)}
              placeholder="Internal notes about this bill..."
              rows={2}
            />
          </Field>
        </section>

        {/* Line items */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-lg font-semibold text-slate-800 dark:text-zinc-200">Line Items</h2>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={() => setLineItems(prev => [...prev, makeLineItem()])}
              icon={<Plus className="size-4" />}
            >
              Add item
            </Button>
          </div>

          {fieldErrors.lineItems && (
            <p className="text-sm text-red-600 dark:text-red-400">{fieldErrors.lineItems}</p>
          )}

          <div className="space-y-4">
            {lineItems.map((li, idx) => (
              <div
                key={li.key}
                className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-zinc-700 dark:bg-zinc-800/50"
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="text-sm font-medium text-slate-600 dark:text-zinc-400">
                    Item {idx + 1}
                  </span>
                  {lineItems.length > 1 && (
                    <button
                      type="button"
                      onClick={() => removeLineItem(li.key)}
                      className="text-text-muted hover:text-red-500 dark:text-zinc-400 dark:hover:text-red-400 p-1"
                      aria-label={`Remove item ${idx + 1}`}
                    >
                      <Trash2 className="size-4" />
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div className="sm:col-span-2">
                    <Field label="Description" htmlFor={`desc-${li.key}`}>
                      <Input
                        id={`desc-${li.key}`}
                        value={li.description}
                        onChange={e => updateLineItem(li.key, { description: e.target.value })}
                        placeholder="What was purchased"
                      />
                    </Field>
                  </div>

                  <Field label="Qty" htmlFor={`qty-${li.key}`}>
                    <Input
                      id={`qty-${li.key}`}
                      type="number"
                      min="0"
                      step="1"
                      value={li.quantity}
                      onChange={e => updateLineItem(li.key, { quantity: Number(e.target.value) || 0 })}
                    />
                  </Field>

                  <Field label="Unit cost" htmlFor={`cost-${li.key}`}>
                    <MoneyInput
                      id={`cost-${li.key}`}
                      valuePence={li.unitCostPence}
                      onChange={pence => updateLineItem(li.key, { unitCostPence: pence ?? 0 })}
                    />
                  </Field>

                  <Field label="VAT rate" htmlFor={`vat-${li.key}`}>
                    <Select
                      id={`vat-${li.key}`}
                      value={li.vatRateBp}
                      onChange={e => updateLineItem(li.key, { vatRateBp: Number(e.target.value) })}
                    >
                      <option value="0">0%</option>
                      <option value="500">5%</option>
                      <option value="2000">20%</option>
                    </Select>
                  </Field>

                  <Field label="Category" htmlFor={`cat-${li.key}`} optional>
                    <Input
                      id={`cat-${li.key}`}
                      value={li.category}
                      onChange={e => updateLineItem(li.key, { category: e.target.value })}
                      placeholder="e.g. Materials"
                    />
                  </Field>

                  <div className="sm:col-span-2">
                    <p className="text-sm font-medium text-slate-700 dark:text-zinc-300">
                      Line total: £{(li.totalPence / 100).toFixed(2)}
                      {li.vatRateBp > 0 && (
                        <span className="text-slate-500 dark:text-zinc-400 ml-2">
                          (incl. £{(Math.round(li.totalPence * li.vatRateBp / 10000) / 100).toFixed(2)} VAT)
                        </span>
                      )}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Totals */}
        <section className="rounded-lg border border-slate-200 bg-white p-4 dark:border-zinc-700 dark:bg-zinc-900">
          <div className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-zinc-400">Subtotal</span>
              <span className="font-medium text-slate-900 dark:text-zinc-100">£{(subtotalPence / 100).toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-600 dark:text-zinc-400">VAT</span>
              <span className="font-medium text-slate-900 dark:text-zinc-100">£{(vatAmountPence / 100).toFixed(2)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 dark:border-zinc-700 pt-2">
              <span className="font-semibold text-slate-900 dark:text-zinc-100">Total</span>
              <span className="font-semibold text-slate-900 dark:text-zinc-100">£{(totalPence / 100).toFixed(2)}</span>
            </div>
          </div>
        </section>

        {/* Actions */}
        <div className="flex items-center gap-3">
          <Button type="submit" loading={saving} icon={saving ? <Loader2 className="size-4 animate-spin" /> : undefined}>
            Create bill
          </Button>
          <Button type="button" variant="secondary" onClick={() => router.back()}>
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
