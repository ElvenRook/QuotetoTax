"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save, Loader2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";

interface Supplier {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  addressLine1: string | null;
  addressLine2: string | null;
  city: string | null;
  county: string | null;
  postcode: string | null;
  website: string | null;
  vatNumber: string | null;
  notes: string | null;
}

interface SupplierDetailProps {
  supplierId: string;
}

export function SupplierDetail({ supplierId }: SupplierDetailProps) {
  const router = useRouter();
  const [supplier, setSupplier] = useState<Supplier | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<Partial<Supplier>>({});

  useEffect(() => {
    (async () => {
      try {
        const data = await clientApi<Supplier>(`/api/suppliers/${supplierId}`);
        setSupplier(data);
        setForm(data);
      } catch (e) {
        setError(errorMessage(e, "Failed to load supplier"));
      } finally {
        setLoading(false);
      }
    })();
  }, [supplierId]);

  const handleSave = useCallback(async () => {
    if (!form.name?.trim()) {
      setError("Supplier name is required");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const updated = await clientApi<Supplier>(`/api/suppliers/${supplierId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      setSupplier(updated);
      setForm(updated);
    } catch (e) {
      setError(errorMessage(e, "Failed to save supplier"));
    } finally {
      setSaving(false);
    }
  }, [supplierId, form]);

  const handleDelete = useCallback(async () => {
    if (!confirm("Delete this supplier? This cannot be undone.")) return;
    try {
      await clientApi(`/api/suppliers/${supplierId}`, { method: "DELETE" });
      router.push("/suppliers");
    } catch (e) {
      setError(errorMessage(e, "Failed to delete supplier"));
    }
  }, [supplierId, router]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="size-6 animate-spin text-slate-500 dark:text-zinc-400" />
      </div>
    );
  }

  if (!supplier) {
    return (
      <div className="text-center py-12">
        <p className="text-sm text-slate-500 dark:text-zinc-400">Supplier not found</p>
        <Button variant="secondary" size="sm" className="mt-3" onClick={() => router.push("/suppliers")}>
          Back to suppliers
        </Button>
      </div>
    );
  }

  const update = (field: string, value: string | null) => setForm(prev => ({ ...prev, [field]: value }));

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => router.push("/suppliers")} icon={<ArrowLeft className="size-4" />}>
          Back
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-zinc-100">Edit Supplier</h1>
        </div>
        <Button onClick={handleSave} loading={saving} icon={saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}>
          Save
        </Button>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Form */}
      <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
        <h3 className="font-medium text-slate-900 dark:text-zinc-100">Basic Information</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Name *</label>
            <Input value={form.name ?? ""} onChange={(e) => update("name", e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Contact name</label>
            <Input value={form.contactName ?? ""} onChange={(e) => update("contactName", e.target.value || null)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Email</label>
            <Input type="email" value={form.email ?? ""} onChange={(e) => update("email", e.target.value || null)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Phone</label>
            <Input value={form.phone ?? ""} onChange={(e) => update("phone", e.target.value || null)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Website</label>
            <Input value={form.website ?? ""} onChange={(e) => update("website", e.target.value || null)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">VAT number</label>
            <Input value={form.vatNumber ?? ""} onChange={(e) => update("vatNumber", e.target.value || null)} />
          </div>
        </div>
      </div>

      <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
        <h3 className="font-medium text-slate-900 dark:text-zinc-100">Address</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Address line 1</label>
            <Input value={form.addressLine1 ?? ""} onChange={(e) => update("addressLine1", e.target.value || null)} />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Address line 2</label>
            <Input value={form.addressLine2 ?? ""} onChange={(e) => update("addressLine2", e.target.value || null)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">City</label>
            <Input value={form.city ?? ""} onChange={(e) => update("city", e.target.value || null)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">County</label>
            <Input value={form.county ?? ""} onChange={(e) => update("county", e.target.value || null)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Postcode</label>
            <Input value={form.postcode ?? ""} onChange={(e) => update("postcode", e.target.value || null)} />
          </div>
        </div>
      </div>

      <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
        <h3 className="font-medium text-slate-900 dark:text-zinc-100">Notes</h3>
        <textarea
          value={form.notes ?? ""}
          onChange={(e) => update("notes", e.target.value || null)}
          rows={3}
          className="w-full rounded-lg border border-slate-500 px-3 py-2 text-sm dark:border-zinc-500 dark:bg-zinc-800"
          placeholder="Any notes about this supplier..."
        />
      </div>

      {/* Danger zone */}
      <div className="rounded-lg border border-red-200 p-4 dark:border-red-900/50">
        <h3 className="font-medium text-red-700 dark:text-red-400">Danger zone</h3>
        <p className="mt-1 text-sm text-slate-500 dark:text-zinc-400">
          Deleting a supplier cannot be undone. Purchase orders linked to this supplier will need to be updated.
        </p>
        <Button variant="danger" size="sm" className="mt-3" onClick={handleDelete} icon={<Trash2 className="size-4" />}>
          Delete supplier
        </Button>
      </div>
    </div>
  );
}
