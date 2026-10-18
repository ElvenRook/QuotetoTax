"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Search, Building2, Mail, Phone, Trash2, Pencil, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";

interface Supplier {
  id: string;
  name: string;
  contactName: string | null;
  email: string | null;
  phone: string | null;
  city: string | null;
  postcode: string | null;
  createdAt: string;
}

export function SupplierList() {
  const router = useRouter();
  const [suppliers, setSuppliers] = useState<Supplier[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [error, setError] = useState<string | null>(null);

  const fetchSuppliers = useCallback(async () => {
    try {
      const data = await clientApi<Supplier[]>("/api/suppliers");
      setSuppliers(data);
    } catch (e) {
      setError(errorMessage(e, "Failed to load suppliers"));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchSuppliers(); }, [fetchSuppliers]); // eslint-disable-line react-hooks/set-state-in-effect

  const filtered = suppliers.filter(s =>
    s.name.toLowerCase().includes(search.toLowerCase()) ||
    s.contactName?.toLowerCase().includes(search.toLowerCase()) ||
    s.email?.toLowerCase().includes(search.toLowerCase())
  );

  const handleDelete = useCallback(async (id: string, name: string) => {
    if (!confirm(`Delete supplier "${name}"? This cannot be undone.`)) return;
    try {
      await clientApi(`/api/suppliers/${id}`, { method: "DELETE" });
      setSuppliers(prev => prev.filter(s => s.id !== id));
    } catch (e) {
      setError(errorMessage(e, "Failed to delete supplier"));
    }
  }, []);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="size-6 animate-spin text-slate-500 dark:text-zinc-400" />
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-zinc-100">Suppliers</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Manage your suppliers for purchase orders
          </p>
        </div>
        <Button onClick={() => router.push("/suppliers/new")} icon={<Plus className="size-4" />}>
          Add supplier
        </Button>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Search */}
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400" />
        <Input
          placeholder="Search suppliers..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="pl-9"
        />
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="text-center py-12">
          <Building2 className="mx-auto size-12 text-slate-300 dark:text-zinc-600" />
          <p className="mt-3 text-sm text-slate-500 dark:text-zinc-400">
            {search ? "No suppliers match your search" : "No suppliers yet"}
          </p>
          {!search && (
            <Button
              variant="secondary"
              className="mt-3"
              onClick={() => router.push("/suppliers/new")}
              icon={<Plus className="size-4" />}
            >
              Add your first supplier
            </Button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-zinc-700 dark:border-zinc-700">
          {filtered.map(supplier => (
            <div
              key={supplier.id}
              className="group flex items-center justify-between gap-4 px-4 py-3 hover:bg-slate-50 dark:hover:bg-zinc-800/50"
            >
              <Link
                href={`/suppliers/${supplier.id}`}
                className="min-w-0 cursor-pointer flex-1"
              >
                <p className="font-medium text-slate-900 dark:text-zinc-100 truncate">
                  {supplier.name}
                </p>
                <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-zinc-400">
                  {supplier.contactName && <span>{supplier.contactName}</span>}
                  {supplier.email && (
                    <span className="inline-flex items-center gap-1">
                      <Mail className="size-3" />{supplier.email}
                    </span>
                  )}
                  {supplier.phone && (
                    <span className="inline-flex items-center gap-1">
                      <Phone className="size-3" />{supplier.phone}
                    </span>
                  )}
                  {supplier.city && <span>{supplier.city}</span>}
                </div>
              </Link>
              <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <Button aria-label={`Edit ${supplier.name}`}
                  variant="ghost"
                  size="sm"
                  onClick={() => router.push(`/suppliers/${supplier.id}`)}
                  className="h-11 w-11 p-0"
                >
                  <Pencil className="size-4" />
                </Button>
                <Button aria-label={`Delete ${supplier.name}`}
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDelete(supplier.id, supplier.name)}
                  className="h-11 w-11 p-0"
                >
                  <Trash2 className="size-4 text-red-500" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
