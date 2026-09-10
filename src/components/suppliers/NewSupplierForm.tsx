"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Save, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";

export function NewSupplierForm() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    contactName: "",
    email: "",
    phone: "",
    addressLine1: "",
    addressLine2: "",
    city: "",
    county: "",
    postcode: "",
    website: "",
    vatNumber: "",
    notes: "",
  });

  const handleSave = useCallback(async () => {
    if (!form.name.trim()) {
      setError("Supplier name is required");
      return;
    }
    setSaving(true);
    setError(null);
    try {
      const data = await clientApi<{ id: string }>("/api/suppliers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          contactName: form.contactName || null,
          email: form.email || null,
          phone: form.phone || null,
          addressLine1: form.addressLine1 || null,
          addressLine2: form.addressLine2 || null,
          city: form.city || null,
          county: form.county || null,
          postcode: form.postcode || null,
          website: form.website || null,
          vatNumber: form.vatNumber || null,
          notes: form.notes || null,
        }),
      });
      router.push(`/suppliers/${data.id}`);
    } catch (e) {
      setError(errorMessage(e, "Failed to create supplier"));
    } finally {
      setSaving(false);
    }
  }, [form, router]);

  const update = (field: string, value: string) => setForm(prev => ({ ...prev, [field]: value }));

  return (
    <div className="space-y-6 max-w-2xl">
      {/* Header */}
      <div className="flex items-center gap-3">
        <Button variant="ghost" size="sm" onClick={() => router.push("/suppliers")} icon={<ArrowLeft className="size-4" />}>
          Back
        </Button>
        <div className="flex-1">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-zinc-100">New Supplier</h1>
        </div>
        <Button onClick={handleSave} loading={saving} icon={saving ? <Loader2 className="size-4 animate-spin" /> : <Save className="size-4" />}>
          Create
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
            <Input value={form.name} onChange={(e) => update("name", e.target.value)} placeholder="Supplier name" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Contact name</label>
            <Input value={form.contactName} onChange={(e) => update("contactName", e.target.value)} placeholder="Contact person" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Email</label>
            <Input type="email" value={form.email} onChange={(e) => update("email", e.target.value)} placeholder="email@example.com" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Phone</label>
            <Input value={form.phone} onChange={(e) => update("phone", e.target.value)} placeholder="01onal 123 456" />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Website</label>
            <Input value={form.website} onChange={(e) => update("website", e.target.value)} placeholder="https://..." />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">VAT number</label>
            <Input value={form.vatNumber} onChange={(e) => update("vatNumber", e.target.value)} placeholder="GB 123 4567 89" />
          </div>
        </div>
      </div>

      <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
        <h3 className="font-medium text-slate-900 dark:text-zinc-100">Address</h3>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Address line 1</label>
            <Input value={form.addressLine1} onChange={(e) => update("addressLine1", e.target.value)} />
          </div>
          <div className="sm:col-span-2">
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Address line 2</label>
            <Input value={form.addressLine2} onChange={(e) => update("addressLine2", e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">City</label>
            <Input value={form.city} onChange={(e) => update("city", e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">County</label>
            <Input value={form.county} onChange={(e) => update("county", e.target.value)} />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-slate-600 dark:text-zinc-400">Postcode</label>
            <Input value={form.postcode} onChange={(e) => update("postcode", e.target.value)} />
          </div>
        </div>
      </div>

      <div className="space-y-4 rounded-lg border border-slate-200 p-4 dark:border-zinc-700">
        <h3 className="font-medium text-slate-900 dark:text-zinc-100">Notes</h3>
        <textarea
          value={form.notes}
          onChange={(e) => update("notes", e.target.value)}
          rows={3}
          className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm dark:border-zinc-600 dark:bg-zinc-800"
          placeholder="Any notes about this supplier..."
        />
      </div>
    </div>
  );
}
