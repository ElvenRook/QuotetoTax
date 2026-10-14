"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Search, FileText, Trash2, Pencil, Receipt, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { EmptyState } from "@/components/ui/display";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { clientApi, errorMessage } from "@/lib/client-api";
import { penceToInputString } from "@/lib/money";

interface SupplierBillLineItem {
  id: string;
  description: string;
  quantity: number;
  unitCostPence: number;
  vatRateBp: number;
  totalPence: number;
  category: string | null;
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
  lineItems: SupplierBillLineItem[];
  createdAt: string;
  updatedAt: string;
}

const STATUS_STYLES: Record<string, string> = {
  DRAFT: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
  RECEIVED: "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-400 dark:border-blue-800",
  VERIFIED: "bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950 dark:text-violet-400 dark:border-violet-800",
  PAID: "bg-green-50 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-400 dark:border-green-800",
};

const STATUS_LABELS: Record<string, string> = {
  DRAFT: "Draft",
  RECEIVED: "Received",
  VERIFIED: "Verified",
  PAID: "Paid",
};

function StatusBadge({ status }: { status: string }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${STATUS_STYLES[status] ?? STATUS_STYLES.DRAFT}`}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  );
}

function fmtDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function SupplierBillList() {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [deleting, setDeleting] = useState<string | null>(null);

  const fetcher = useCallback(async (signal: AbortSignal) => {
    const params = new URLSearchParams();
    if (statusFilter) params.set("status", statusFilter);
    const url = `/api/supplier-bills${params.toString() ? `?${params}` : ""}`;
    const res = await clientApi<{ bills: SupplierBill[] }>(url, { signal });
    return res.bills;
  }, [statusFilter]);

  const { data: bills, loading, error, refetch } = useAsyncData(fetcher, [statusFilter]);

  const filtered = (bills ?? []).filter(b =>
    b.billNumber.toLowerCase().includes(search.toLowerCase()) ||
    b.supplierName?.toLowerCase().includes(search.toLowerCase())
  );

  const handleDelete = useCallback(async (id: string, billNumber: string) => {
    if (!confirm(`Delete bill "${billNumber}"? This cannot be undone.`)) return;
    setDeleting(id);
    try {
      await clientApi(`/api/supplier-bills/${id}`, { method: "DELETE" });
      refetch();
    } catch (e) {
      alert(errorMessage(e, "Failed to delete bill"));
    } finally {
      setDeleting(null);
    }
  }, [refetch]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-zinc-100">Supplier Bills</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Track purchase invoices for VAT reclaim
          </p>
        </div>
        <Button onClick={() => router.push("/supplier-bills/new")} icon={<Plus className="size-4" />}>
          Add bill
        </Button>
      </div>

      {/* Error */}
      {error && (
        <div className="rounded-lg bg-red-50 p-3 text-sm text-red-700 dark:bg-red-950/40 dark:text-red-300">
          {error}
        </div>
      )}

      {/* Filters */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-500 dark:text-zinc-400" />
          <Input
            placeholder="Search bills..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex gap-1">
          {["", "DRAFT", "RECEIVED", "VERIFIED", "PAID"].map(s => (
            <button
              key={s}
              onClick={() => setStatusFilter(s)}
              className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors min-h-[44px] ${
                statusFilter === s
                  ? "bg-primary-100 text-primary-700 dark:text-primary-300 dark:bg-primary-900/40 dark:text-primary-400"
                  : "text-slate-600 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
              }`}
            >
              {s ? STATUS_LABELS[s] : "All"}
            </button>
          ))}
        </div>
      </div>

      {/* Loading */}
      {loading && (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="size-6 animate-spin text-slate-500 dark:text-zinc-400" />
        </div>
      )}

      {/* Empty state */}
      {!loading && filtered.length === 0 && (
        <EmptyState
          icon={<Receipt className="size-6" />}
          title={search || statusFilter ? "No bills match your filters" : "No supplier bills yet"}
          description="Record purchase invoices to track VAT you can reclaim from HMRC."
          action={
            !search && !statusFilter ? (
              <Button size="sm" onClick={() => router.push("/supplier-bills/new")} icon={<Plus className="size-4" />}>
                Add your first bill
              </Button>
            ) : undefined
          }
        />
      )}

      {/* List */}
      {!loading && filtered.length > 0 && (
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-zinc-700 dark:border-zinc-700">
          {filtered.map(bill => (
            <div
              key={bill.id}
              className="group flex items-center justify-between gap-4 px-4 py-3 hover:bg-slate-50 dark:hover:bg-zinc-800/50"
            >
              <Link
                href={`/supplier-bills/${bill.id}`}
                className="min-w-0 cursor-pointer flex-1"
              >
                <div className="flex items-center gap-2">
                  <FileText className="size-4 shrink-0 text-slate-500 dark:text-zinc-400" />
                  <p className="font-medium text-slate-900 dark:text-zinc-100 truncate">
                    {bill.billNumber}
                  </p>
                  <StatusBadge status={bill.status} />
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-zinc-400">
                  {bill.supplierName && <span>{bill.supplierName}</span>}
                  <span>{fmtDate(bill.dateIssued)}</span>
                  <span className="font-medium text-slate-700 dark:text-zinc-300">
                    {penceToInputString(bill.totalPence)}
                  </span>
                  {bill.isVatRegistered && bill.vatAmountPence > 0 && (
                    <span className="text-green-700 dark:text-green-400">
                      VAT {penceToInputString(bill.vatAmountPence)}
                    </span>
                    )}
                  </div>
                </Link>
                <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                <Button aria-label={`Edit bill ${bill.billNumber}`}
                  variant="ghost"
                  size="sm"
                  onClick={() => router.push(`/supplier-bills/${bill.id}`)}
                  className="h-11 w-11 p-0"
                >
                  <Pencil className="size-4" />
                </Button>
                <Button aria-label={`Delete bill ${bill.billNumber}`}
                  variant="ghost"
                  size="sm"
                  onClick={() => handleDelete(bill.id, bill.billNumber)}
                  loading={deleting === bill.id}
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
