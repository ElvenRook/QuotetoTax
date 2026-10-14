"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, Save, Loader2, Trash2, Send, CheckCircle2, Package,
  FileText, XCircle, Clock, Plus, Pencil, Download, Link2, Unlink,
} from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input, Select, MoneyInput } from "@/components/ui/inputs";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";
import { penceToInputString } from "@/lib/money";
import { CATEGORY_LABELS, CATEGORY_OPTIONS } from "@/lib/calc/types";
import type { LineItemCategory } from "@prisma/client";

interface PoLineItem {
  id: string;
  description: string;
  quantity: number;
  unit: string;
  unitCostPence: number;
  totalPence: number;
  taxRateBp: number;
  category: string | null;
  notes: string | null;
}

interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: string;
  supplierId: string | null;
  supplierName: string | null;
  jobId: string | null;
  quotationId: string | null;
  invoiceId: string | null;
  invoice: {
    id: string;
    invoiceNumber: string;
    grandTotalPence: number;
    status: string;
  } | null;
  deliveryAddress: string | null;
  requiredDate: string | null;
  expectedDate: string | null;
  subtotalPence: number;
  vatBp: number;
  totalPence: number;
  notes: string | null;
  createdAt: string;
  lineItems: PoLineItem[];
}

interface PoActivity {
  id: string;
  action: string;
  userId: string | null;
  userName: string | null;
  details: string | null;
  createdAt: string;
}

interface Supplier {
  id: string;
  name: string;
}

interface InvoiceOption {
  id: string;
  invoiceNumber: string;
  grandTotalPence: number;
  status: string;
  clientName: string | null;
  issuedAt: string | null;
}

interface PoDetailProps {
  poId: string;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: typeof FileText; next: string[] }> = {
  DRAFT: { label: "Draft", color: "bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300", icon: FileText, next: ["APPROVED", "CANCELLED"] },
  APPROVED: { label: "Approved", color: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300", icon: CheckCircle2, next: ["SENT", "CANCELLED"] },
  SENT: { label: "Sent", color: "bg-amber-100 text-amber-700 dark:text-amber-400 dark:bg-amber-900/40 dark:text-amber-300", icon: Send, next: ["RECEIVED", "CANCELLED"] },
  RECEIVED: { label: "Received", color: "bg-green-100 text-green-700 dark:text-green-400 dark:bg-green-900/40 dark:text-green-300", icon: Package, next: ["BILLED"] },
  BILLED: { label: "Billed", color: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300", icon: FileText, next: [] },
  CANCELLED: { label: "Cancelled", color: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300", icon: XCircle, next: [] },
};

const STATUS_LABELS: Record<string, string> = {
  APPROVED: "Approve",
  SENT: "Mark sent",
  RECEIVED: "Mark received",
  BILLED: "Mark billed",
  CANCELLED: "Cancel",
};

const UNITS = ["", "unit", "hrs", "day", "m", "m²", "m³", "kg", "no.", "call-out", "box", "pack"] as const;

export function PoDetail({ poId }: PoDetailProps) {
  const router = useRouter();
  const [po, setPo] = useState<PurchaseOrder | null>(null);
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [activities, setActivities] = useState<PoActivity[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState<Partial<PurchaseOrder>>({});
  const [lineItems, setLineItems] = useState<PoLineItem[]>([]);
  const [showInvoiceModal, setShowInvoiceModal] = useState(false);
  const [invoiceOptions, setInvoiceOptions] = useState<InvoiceOption[]>([]);
  const [invoiceLoading, setInvoiceLoading] = useState(false);
  const [invoiceSaving, setInvoiceSaving] = useState(false);
  const [invoiceSearch, setInvoiceSearch] = useState("");

  useEffect(() => {
    (async () => {
      try {
        const [poData, suppliersData, actData] = await Promise.all([
          clientApi<PurchaseOrder>(`/api/purchase-orders/${poId}`),
          clientApi<Supplier[]>("/api/suppliers"),
          clientApi<PoActivity[]>(`/api/purchase-orders/${poId}/activity`),
        ]);
        setPo(poData);
        setForm(poData);
        setLineItems(poData.lineItems);
        setSuppliers(suppliersData);
        setActivities(actData);
      } catch (e) {
        setError(errorMessage(e, "Failed to load purchase order"));
      } finally {
        setLoading(false);
      }
    })();
  }, [poId]);

  const handleSave = useCallback(async () => {
    setSaving(true);
    setError(null);
    try {
      const updated = await clientApi<PurchaseOrder>(`/api/purchase-orders/${poId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          supplierId: form.supplierId || null,
          deliveryAddress: form.deliveryAddress || null,
          requiredDate: form.requiredDate || null,
          expectedDate: form.expectedDate || null,
          notes: form.notes || null,
          lineItems: lineItems.map(li => ({
            description: li.description,
            quantity: li.quantity,
            unit: li.unit,
            unitCostPence: li.unitCostPence,
            taxRateBp: li.taxRateBp,
            category: li.category,
            notes: li.notes,
          })),
        }),
      });
      setPo(updated);
      setForm(updated);
      setLineItems(updated.lineItems);
      setEditing(false);
    } catch (e) {
      setError(errorMessage(e, "Failed to save purchase order"));
    } finally {
      setSaving(false);
    }
  }, [poId, form, lineItems]);

  const handleStatusChange = useCallback(async (nextStatus: string) => {
    const label = STATUS_LABELS[nextStatus] ?? nextStatus;
    if (!confirm(`Are you sure you want to ${label.toLowerCase()} this purchase order?`)) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await clientApi<PurchaseOrder>(`/api/purchase-orders/${poId}/status`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: nextStatus }),
      });
      setPo(updated);
      setForm(updated);
      setLineItems(updated.lineItems);
      // Refresh activities
      const actData = await clientApi<PoActivity[]>(`/api/purchase-orders/${poId}/activity`);
      setActivities(actData);
    } catch (e) {
      setError(errorMessage(e, `Failed to ${label.toLowerCase()}`));
    } finally {
      setSaving(false);
    }
  }, [poId]);

  const handleDelete = useCallback(async () => {
    if (!confirm("Delete this purchase order? This cannot be undone.")) return;
    try {
      await clientApi(`/api/purchase-orders/${poId}`, { method: "DELETE" });
      router.push("/purchase-orders");
    } catch (e) {
      setError(errorMessage(e, "Failed to delete purchase order"));
    }
  }, [poId, router]);

  const handleLinkInvoice = useCallback(async (invoiceId: string) => {
    setInvoiceSaving(true);
    setError(null);
    try {
      const updated = await clientApi<PurchaseOrder>(`/api/purchase-orders/${poId}/invoice`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ invoiceId }),
      });
      setPo(updated);
      setForm(updated);
      setLineItems(updated.lineItems);
      setShowInvoiceModal(false);
      const actData = await clientApi<PoActivity[]>(`/api/purchase-orders/${poId}/activity`);
      setActivities(actData);
    } catch (e) {
      setError(errorMessage(e, "Failed to link invoice"));
    } finally {
      setInvoiceSaving(false);
    }
  }, [poId]);

  const handleUnlinkInvoice = useCallback(async () => {
    if (!confirm("Unlink the invoice? The PO status will revert to RECEIVED.")) return;
    setSaving(true);
    setError(null);
    try {
      const updated = await clientApi<PurchaseOrder>(`/api/purchase-orders/${poId}/invoice`, {
        method: "DELETE",
      });
      setPo(updated);
      setForm(updated);
      setLineItems(updated.lineItems);
      const actData = await clientApi<PoActivity[]>(`/api/purchase-orders/${poId}/activity`);
      setActivities(actData);
    } catch (e) {
      setError(errorMessage(e, "Failed to unlink invoice"));
    } finally {
      setSaving(false);
    }
  }, [poId]);

  const openInvoiceModal = useCallback(async () => {
    setShowInvoiceModal(true);
    setInvoiceLoading(true);
    try {
      const invoices = await clientApi<InvoiceOption[]>("/api/invoices?status=DRAFT,SENT,PAID");
      setInvoiceOptions(invoices);
    } catch {
      setInvoiceOptions([]);
    } finally {
      setInvoiceLoading(false);
    }
  }, []);

  const addLineItem = useCallback(() => {
    setLineItems(prev => [...prev, {
      id: `new_${Date.now()}`,
      description: "",
      quantity: 1,
      unit: "",
      unitCostPence: 0,
      totalPence: 0,
      taxRateBp: 2000,
      category: null,
      notes: null,
    }]);
  }, []);

  const updateLineItem = useCallback((id: string, field: keyof PoLineItem, value: unknown) => {
    setLineItems(prev => prev.map((li) => {
      if (li.id !== id) return li;
      const updated = { ...li, [field]: value };
      if (field === "quantity" || field === "unitCostPence") {
        updated.totalPence = Math.round(updated.unitCostPence * updated.quantity);
      }
      return updated;
    }));
  }, []);

  const removeLineItem = useCallback((id: string) => {
    setLineItems(prev => prev.filter(li => li.id !== id));
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="size-6 animate-spin text-slate-500 dark:text-zinc-400" />
      </div>
    );
  }

  if (!po) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-slate-500 dark:text-zinc-400">Purchase order not found</p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => router.push("/purchase-orders")}>
          Back to purchase orders
        </Button>
      </div>
    );
  }

  const cfg = STATUS_CONFIG[po.status] ?? STATUS_CONFIG.DRAFT;
  const StatusIcon = cfg.icon;
  const isDraft = po.status === "DRAFT";

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => router.push("/purchase-orders")} icon={<ArrowLeft className="size-4" />}>
          Back
        </Button>
        <div className="flex-1">
          <div className="flex items-center gap-3">
            <h1 className="text-2xl font-bold text-slate-900 dark:text-zinc-100">{po.poNumber}</h1>
            <span className={cn("inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs font-medium", cfg.color)}>
              <StatusIcon className="size-3.5" />
              {cfg.label}
            </span>
          </div>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            {po.supplierName ?? "No supplier"} · Created {new Date(po.createdAt).toLocaleDateString("en-GB")}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="ghost"
            size="sm"
            onClick={() => window.open(`/api/purchase-orders/${poId}/pdf`, "_blank", "noopener,noreferrer")}
            icon={<Download className="size-4" />}
          >
            PDF
          </Button>
          {isDraft && (
            <Button variant="secondary" size="sm" onClick={() => setEditing(!editing)} icon={<Pencil className="size-4" />}>
              {editing ? "Cancel" : "Edit"}
            </Button>
          )}
          {isDraft && (
            <Button variant="danger" size="sm" onClick={handleDelete} icon={<Trash2 className="size-4" />}>
              Delete
            </Button>
          )}
          {editing && (
            <Button onClick={handleSave} loading={saving} icon={saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}>
              Save
            </Button>
          )}
        </div>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Status actions */}
      {cfg.next.length > 0 && !editing && (
        <div className="flex flex-wrap gap-2">
          {cfg.next.map(next => (
            <Button
              key={next}
              variant={next === "CANCELLED" ? "danger" : "secondary"}
              size="sm"
              onClick={() => handleStatusChange(next)}
              loading={saving}
            >
              {STATUS_LABELS[next] ?? next}
            </Button>
          ))}
        </div>
      )}

      {/* Invoice linking */}
      {(po.status === "RECEIVED" || po.status === "BILLED") && (
        <div className="rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
          <div className="flex items-center justify-between">
            <h3 className="font-medium text-slate-900 dark:text-zinc-100">Linked Invoice</h3>
            {po.invoice ? (
              <div className="flex items-center gap-3">
                <div className="text-sm">
                  <span className="font-medium text-slate-900 dark:text-zinc-100">{po.invoice.invoiceNumber}</span>
                  <span className="ml-2 text-slate-500 dark:text-zinc-400">
                    {penceToInputString(po.invoice.grandTotalPence)}
                  </span>
                  <span className={cn(
                    "ml-2 inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium",
                    po.invoice.status === "PAID" ? "bg-green-100 text-green-700 dark:text-green-400 dark:bg-green-900/40 dark:text-green-300" :
                    po.invoice.status === "VOID" ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300" :
                    "bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300"
                  )}>
                    {po.invoice.status}
                  </span>
                </div>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={handleUnlinkInvoice}
                  loading={saving}
                  icon={<Unlink className="size-4" />}
                >
                  Unlink
                </Button>
              </div>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                onClick={openInvoiceModal}
                icon={<Link2 className="size-4" />}
              >
                Link Invoice
              </Button>
            )}
          </div>
          {!po.invoice && (
            <p className="mt-1 text-xs text-slate-500 dark:text-zinc-400">
              Link a supplier invoice to track billing against this purchase order.
            </p>
          )}
        </div>
      )}

      {/* Invoice linking modal */}
      {showInvoiceModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
          <div className="mx-4 w-full max-w-lg rounded-xl bg-white p-6 shadow-xl dark:bg-zinc-900">
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-lg font-semibold text-slate-900 dark:text-zinc-100">Link Invoice</h3>
              <Button variant="ghost" size="sm" onClick={() => setShowInvoiceModal(false)} icon={<XCircle className="size-4" />} />
            </div>
            <Input
              value={invoiceSearch}
              onChange={(e) => setInvoiceSearch(e.target.value)}
              placeholder="Search invoices..."
              className="mb-3"
            />
            {invoiceLoading ? (
              <div className="flex items-center justify-center py-8">
                <Loader2 className="size-5 animate-spin text-slate-500 dark:text-zinc-400" />
              </div>
            ) : (
              <div className="max-h-80 overflow-y-auto space-y-2">
                {invoiceOptions
                  .filter(inv => {
                    if (!invoiceSearch) return true;
                    const q = invoiceSearch.toLowerCase();
                    return (
                      inv.invoiceNumber.toLowerCase().includes(q) ||
                      (inv.clientName ?? "").toLowerCase().includes(q)
                    );
                  })
                  .map(inv => (
                    <button
                      key={inv.id}
                      onClick={() => handleLinkInvoice(inv.id)}
                      disabled={invoiceSaving}
                      className="w-full rounded-lg border border-slate-200 p-3 text-left hover:bg-slate-50 dark:border-zinc-700 dark:hover:bg-zinc-800 disabled:opacity-50"
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-sm font-medium text-slate-900 dark:text-zinc-100">{inv.invoiceNumber}</span>
                        <span className="text-sm tabular-nums text-slate-700 dark:text-zinc-300">{penceToInputString(inv.grandTotalPence)}</span>
                      </div>
                      <div className="mt-0.5 flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                        <span>{inv.clientName ?? "No client"}</span>
                        {inv.issuedAt && <span>· {new Date(inv.issuedAt).toLocaleDateString("en-GB")}</span>}
                        <span className={cn(
                          "ml-auto inline-flex items-center rounded-full px-1.5 py-0.5 text-[10px] font-medium",
                          inv.status === "PAID" ? "bg-green-100 text-green-700 dark:text-green-400 dark:bg-green-900/40 dark:text-green-300" :
                          "bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300"
                        )}>
                          {inv.status}
                        </span>
                      </div>
                    </button>
                  ))}
                {invoiceOptions.length === 0 && (
                  <p className="py-4 text-center text-sm text-slate-500 dark:text-zinc-400">No invoices available</p>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Details */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
          <h3 className="font-medium text-slate-900 dark:text-zinc-100">Order Details</h3>
          <div className="space-y-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Supplier</label>
              {editing ? (
                <select
                  value={form.supplierId ?? ""}
                  onChange={(e) => setForm(prev => ({ ...prev, supplierId: e.target.value || null }))}
                  className="w-full rounded-lg border border-slate-500 px-3 py-2 text-sm dark:border-zinc-500 dark:bg-zinc-800"
                >
                  <option value="">No supplier</option>
                  {suppliers.map(s => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
              ) : (
                <p className="text-sm text-slate-900 dark:text-zinc-100">{po.supplierName ?? "—"}</p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Required date</label>
              {editing ? (
                <Input
                  type="date"
                  value={form.requiredDate?.split("T")[0] ?? ""}
                  onChange={(e) => setForm(prev => ({ ...prev, requiredDate: e.target.value || null }))}
                />
              ) : (
                <p className="text-sm text-slate-900 dark:text-zinc-100">
                  {po.requiredDate ? new Date(po.requiredDate).toLocaleDateString("en-GB") : "—"}
                </p>
              )}
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Expected date</label>
              {editing ? (
                <Input
                  type="date"
                  value={form.expectedDate?.split("T")[0] ?? ""}
                  onChange={(e) => setForm(prev => ({ ...prev, expectedDate: e.target.value || null }))}
                />
              ) : (
                <p className="text-sm text-slate-900 dark:text-zinc-100">
                  {po.expectedDate ? new Date(po.expectedDate).toLocaleDateString("en-GB") : "—"}
                </p>
              )}
            </div>
          </div>
        </div>

        <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
          <h3 className="font-medium text-slate-900 dark:text-zinc-100">Totals</h3>
          <div className="space-y-2">
            <div className="flex justify-between text-sm">
              <span className="text-slate-500 dark:text-zinc-400">Subtotal</span>
              <span className="tabular-nums text-slate-900 dark:text-zinc-100">{penceToInputString(po.subtotalPence)}</span>
            </div>
            <div className="flex justify-between text-sm">
              <span className="text-slate-500 dark:text-zinc-400">VAT ({po.vatBp / 100}%)</span>
              <span className="tabular-nums text-slate-900 dark:text-zinc-100">{penceToInputString(po.totalPence - po.subtotalPence)}</span>
            </div>
            <div className="flex justify-between border-t border-slate-200 pt-2 text-base font-semibold dark:border-zinc-700">
              <span className="text-slate-900 dark:text-zinc-100">Total</span>
              <span className="tabular-nums text-slate-900 dark:text-zinc-100">{penceToInputString(po.totalPence)}</span>
            </div>
          </div>
        </div>
      </div>

      {/* Line items */}
      <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
        <div className="flex items-center justify-between">
          <h3 className="font-medium text-slate-900 dark:text-zinc-100">Line Items</h3>
          {editing && (
            <Button variant="secondary" size="sm" onClick={addLineItem} icon={<Plus className="size-4" />}>
              Add item
            </Button>
          )}
        </div>
        {lineItems.length === 0 ? (
          <p className="text-sm text-slate-500 dark:text-zinc-400 text-center py-4">No line items</p>
        ) : (
          <div className="space-y-3">
            {/* Column headers (desktop only) */}
            {editing && (
              <div className="hidden sm:grid sm:grid-cols-[1fr,100px,80px,110px,90px,auto] sm:gap-2 sm:px-1">
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Description</span>
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Unit cost</span>
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 text-right">Qty</span>
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Category</span>
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400">Unit</span>
                <span className="text-xs font-medium text-slate-500 dark:text-zinc-400 text-right">Total</span>
              </div>
            )}
            {lineItems.map((li) => (
              <div
                key={li.id}
                className={cn(
                  "space-y-2 rounded-lg p-3 dark:border-zinc-800 sm:grid sm:items-center sm:gap-2 sm:space-y-0 sm:p-0",
                  editing
                    ? "border border-slate-100 sm:border-0"
                    : "border border-slate-200 dark:border-zinc-700 sm:border-0 sm:py-2 sm:border-b sm:last:border-b-0"
                )}
              >
                {editing ? (
                  <>
                    <Input
                      value={li.description}
                      onChange={(e) => updateLineItem(li.id, "description", e.target.value)}
                      placeholder="Item description"
                      aria-label="Description"
                    />
                    <MoneyInput
                      valuePence={li.unitCostPence}
                      onChange={(pence) => updateLineItem(li.id, "unitCostPence", pence ?? 0)}
                      aria-label="Unit cost"
                    />
                    <Input
                      type="number"
                      value={li.quantity}
                      onChange={(e) => updateLineItem(li.id, "quantity", parseFloat(e.target.value) || 0)}
                      placeholder="Qty"
                      className="text-right"
                      aria-label="Quantity"
                      min={0}
                    />
                    <Select
                      value={li.category ?? "OTHER"}
                      onChange={(e) => updateLineItem(li.id, "category", e.target.value)}
                      aria-label="Category"
                    >
                      {CATEGORY_OPTIONS.map((c) => (
                        <option key={c} value={c}>{CATEGORY_LABELS[c]}</option>
                      ))}
                    </Select>
                    <Select
                      value={li.unit}
                      onChange={(e) => updateLineItem(li.id, "unit", e.target.value)}
                      aria-label="Unit"
                    >
                      {UNITS.map((u) => (
                        <option key={u} value={u}>{u || "—"}</option>
                      ))}
                    </Select>
                    <div className="flex items-center justify-between gap-2 sm:justify-end">
                      <span className="text-sm tabular-nums text-slate-700 dark:text-zinc-300 sm:min-w-[80px] sm:text-right">
                        {penceToInputString(li.totalPence)}
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => removeLineItem(li.id)}
                        className="h-8 w-8 shrink-0 p-0"
                        aria-label={`Remove line item: ${li.description || "unnamed"}`}
                      >
                        <Trash2 className="size-4 text-red-500" />
                      </Button>
                    </div>
                  </>
                ) : (
                  <>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-900 dark:text-zinc-100 truncate">{li.description || "—"}</p>
                      <p className="text-xs text-slate-500 dark:text-zinc-400">
                        {li.category ? CATEGORY_LABELS[li.category as LineItemCategory] : ""}
                        {li.unit ? ` · ${li.unit}` : ""}
                      </p>
                    </div>
                    <div className="text-right tabular-nums text-sm text-slate-700 dark:text-zinc-300">
                      {li.quantity} × {penceToInputString(li.unitCostPence)}
                    </div>
                    <div className="text-right text-sm font-medium tabular-nums text-slate-900 dark:text-zinc-100">
                      {penceToInputString(li.totalPence)}
                    </div>
                  </>
                )}
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Notes */}
      {(editing || po.notes) && (
        <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
          <h3 className="font-medium text-slate-900 dark:text-zinc-100">Notes</h3>
          {editing ? (
            <textarea
              value={form.notes ?? ""}
              onChange={(e) => setForm(prev => ({ ...prev, notes: e.target.value || null }))}
              rows={3}
              className="w-full rounded-lg border border-slate-500 px-3 py-2 text-sm dark:border-zinc-500 dark:bg-zinc-800"
            />
          ) : (
            <p className="text-sm text-slate-700 dark:text-zinc-300 whitespace-pre-wrap">{po.notes}</p>
          )}
        </div>
      )}

      {/* Activity log */}
      {activities.length > 0 && (
        <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
          <h3 className="font-medium text-slate-900 dark:text-zinc-100">Activity Log</h3>
          <div className="space-y-3">
            {activities.map(act => (
              <div key={act.id} className="flex items-start gap-3 text-sm">
                <Clock className="mt-0.5 size-4 shrink-0 text-slate-500 dark:text-zinc-400" />
                <div className="min-w-0 flex-1">
                  <p className="text-slate-700 dark:text-zinc-300">{act.details ?? act.action}</p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {act.userName ?? "System"} · {new Date(act.createdAt).toLocaleString("en-GB")}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
