"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save, Loader2, Trash2, Plus } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Field } from "@/components/ui/Field";
import { Input, Textarea, Select, MoneyInput } from "@/components/ui/inputs";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { clientApi, errorMessage } from "@/lib/client-api";
import { penceToInputString } from "@/lib/money";

interface SupplierBillLineItem {
  id: string;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number;
  vatRateBp: number;
  totalPence: number;
  category: string | null;
  notes: string | null;
}

interface SupplierBill {
  id: string;
  supplierId: string | null;
  supplierName: string | null;
  billNumber: string;
  status: string;
  supplierVatNumber: string | null;
  isVatRegistered: boolean;
  dateIssued: string;
  dateReceived: string | null;
  datePaid: string | null;
  subtotalPence: number;
  vatAmountPence: number;
  totalPence: number;
  notes: string | null;
  poId: string | null;
  jobId: string | null;
  lineItems: SupplierBillLineItem[];
  createdAt: string;
  updatedAt: string;
}

interface Supplier {
  id: string;
  name: string;
}

const STATUS_STYLES: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
  RECEIVED: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-400 dark:border-blue-800",
  VERIFIED: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950 dark:text-violet-400 dark:border-violet-800",
  PAID: "bg-green-50 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-400 dark:border-green-800",
};

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

let nextKey = 1000;

export function SupplierBillDetail({ billId }: { billId: string }) {
  const router = useRouter();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  const fetcher = useCallback(async (signal: AbortSignal) => {
    return clientApi<SupplierBill>(`/api/supplier-bills/${billId}`, { signal });
  }, [billId]);

  const { data: bill, loading, error: loadError, refetch } = useAsyncData(fetcher, [billId]);

  // Editable state — initialized lazily from bill
  const [supplierId, setSupplierId] = useState<string>("");
  const [billNumber, setBillNumber] = useState("");
  const [status, setStatus] = useState("RECEIVED");
  const [dateIssued, setDateIssued] = useState("");
  const [dateReceived, setDateReceived] = useState("");
  const [datePaid, setDatePaid] = useState("");
  const [isVatRegistered, setIsVatRegistered] = useState(true);
  const [supplierVatNumber, setSupplierVatNumber] = useState("");
  const [notes, setNotes] = useState("");
  const [lineItems, setLineItems] = useState<Array<{
    id: string | null;
    key: string;
    description: string;
    quantity: number;
    unit: string;
    unitCostPence: number;
    vatRateBp: number;
    totalPence: number;
    category: string;
    notes: string;
  }>>([]);
  const hydratedRef = useRef(false);

  // Hydrate editable state once from fetched bill
  useEffect(() => {
    if (!bill || hydratedRef.current) return;
    hydratedRef.current = true;
    setSupplierId(bill.supplierId ?? "");
    setBillNumber(bill.billNumber);
    setStatus(bill.status);
    setDateIssued(fmtDate(bill.dateIssued));
    setDateReceived(bill.dateReceived ? fmtDate(bill.dateReceived) : "");
    setDatePaid(bill.datePaid ? fmtDate(bill.datePaid) : "");
    setIsVatRegistered(bill.isVatRegistered);
    setSupplierVatNumber(bill.supplierVatNumber ?? "");
    setNotes(bill.notes ?? "");
    setLineItems(bill.lineItems.map(li => ({
      id: li.id,
      key: `existing-${li.id}`,
      description: li.description,
      quantity: li.quantity,
      unit: li.unit,
      unitCostPence: li.unitCostPence,
      vatRateBp: li.vatRateBp,
      totalPence: li.totalPence,
      category: li.category ?? "",
      notes: li.notes ?? "",
    })));
  }, [bill]);

  useEffect(() => {
    const controller = new AbortController();
    (async () => {
      try {
        const data = await clientApi<Supplier[]>("/api/suppliers", { signal: controller.signal });
        setSuppliers(data);
      } catch { /* non-fatal */ }
    })();
    return () => controller.abort();
  }, []);

  const updateLineItem = useCallback((key: string, patch: Partial<typeof lineItems[number]>) => {
    setLineItems(prev =>
      prev.map(li => {
        if (li.key !== key) return li;
        const updated = { ...li, ...patch };
        const qty = Math.max(0, updated.quantity);
        updated.totalPence = Math.round(qty * updated.unitCostPence);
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

  const handleSave = useCallback(async () => {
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
        dateReceived: dateReceived ? new Date(dateReceived).toISOString() : null,
        datePaid: datePaid ? new Date(datePaid).toISOString() : null,
        subtotalPence,
        vatAmountPence,
        totalPence,
        notes: notes || null,
      };
      await clientApi(`/api/supplier-bills/${billId}`, {
        method: "PATCH",
        body: JSON.stringify(payload),
      });
      refetch();
    } catch (e) {
      setError(errorMessage(e, "Failed to save bill"));
    } finally {
      setSaving(false);
    }
  }, [billId, billNumber, status, supplierId, supplierVatNumber, isVatRegistered, dateIssued, dateReceived, datePaid, notes, lineItems, subtotalPence, vatAmountPence, totalPence, refetch]);

  const handleDelete = useCallback(async () => {
    if (!confirm(`Delete bill "${billNumber}"? This cannot be undone.`)) return;
    setSaving(true);
    try {
      await clientApi(`/api/supplier-bills/${billId}`, { method: "DELETE" });
      router.push("/supplier-bills");
    } catch (e) {
      setError(errorMessage(e, "Failed to delete bill"));
      setSaving(false);
    }
  }, [billId, billNumber, router]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="size-6 animate-spin text-slate-500 dark:text-zinc-400" />
      </div>
    );
  }

  if (loadError || !bill) {
    return (
      <div className="space-y-4">
        <button
          onClick={() => router.back()}
          className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
        >
          <ArrowLeft className="size-4" /> Back
        </button>
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {loadError ?? "Bill not found"}
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      {/* Back link */}
      <button
        onClick={() => router.back()}
        className="inline-flex items-center gap-1.5 text-sm text-slate-600 hover:text-slate-900 dark:text-zinc-400 dark:hover:text-zinc-100"
      >
        <ArrowLeft className="size-4" /> Back to bills
      </button>

      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-zinc-100">{bill.billNumber}</h1>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[bill.status] ?? STATUS_STYLES.DRAFT}`}
            >
              {bill.status}
            </span>
          </div>
          <p className="text-sm text-slate-500 dark:text-zinc-400 mt-1">
            {bill.supplierName ?? "No supplier"} · Total {penceToInputString(bill.totalPence)}
          </p>
        </div>
        <Button
          variant="danger"
          size="sm"
          onClick={handleDelete}
          loading={saving}
          icon={<Trash2 className="size-4" />}
        >
          Delete
        </Button>
      </div>

      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Bill details */}
      <section className="space-y-4">
        <h2 className="text-lg font-semibold text-slate-800 dark:text-zinc-200">Bill Details</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <Field label="Bill number" htmlFor="billNumber" error={fieldErrors.billNumber}>
            <Input id="billNumber" value={billNumber} onChange={e => setBillNumber(e.target.value)} />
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
            <Input id="dateIssued" type="date" value={dateIssued} onChange={e => setDateIssued(e.target.value)} />
          </Field>

          <Field label="Date received" htmlFor="dateReceived" optional>
            <Input id="dateReceived" type="date" value={dateReceived} onChange={e => setDateReceived(e.target.value)} />
          </Field>

          <Field label="Date paid" htmlFor="datePaid" optional>
            <Input id="datePaid" type="date" value={datePaid} onChange={e => setDatePaid(e.target.value)} />
          </Field>

          <Field label="Supplier" htmlFor="supplierId" optional>
            <Select id="supplierId" value={supplierId} onChange={e => setSupplierId(e.target.value)}>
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
            onClick={() => setLineItems(prev => [...prev, {
              id: null,
              key: `new-${nextKey++}`,
              description: "",
              quantity: 1,
              unit: "",
              unitCostPence: 0,
              vatRateBp: 2000,
              totalPence: 0,
              category: "",
              notes: "",
            }])}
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
        <Button onClick={handleSave} loading={saving} icon={saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}>
          Save changes
        </Button>
        <Button variant="secondary" onClick={() => router.back()}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
