"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Search, FileText, Truck, CheckCircle2, XCircle, Clock, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";
import { penceToInputString } from "@/lib/money";

interface PurchaseOrder {
  id: string;
  poNumber: string;
  status: string;
  supplierName: string | null;
  totalPence: number;
  createdAt: string;
  requiredDate: string | null;
}

const STATUS_CONFIG: Record<string, { label: string; color: string; icon: typeof FileText }> = {
  DRAFT: { label: "Draft", color: "bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300", icon: FileText },
  APPROVED: { label: "Approved", color: "bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300", icon: CheckCircle2 },
  SENT: { label: "Sent", color: "bg-amber-100 text-amber-700 dark:text-amber-400 dark:bg-amber-900/40 dark:text-amber-300", icon: Truck },
  RECEIVED: { label: "Received", color: "bg-green-100 text-green-700 dark:text-green-400 dark:bg-green-900/40 dark:text-green-300", icon: CheckCircle2 },
  BILLED: { label: "Billed", color: "bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300", icon: FileText },
  CANCELLED: { label: "Cancelled", color: "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300", icon: XCircle },
};

export function PurchaseOrderList() {
  const router = useRouter();
  const [orders, setOrders] = useState<PurchaseOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("");
  const [error, setError] = useState<string | null>(null);

  const fetchOrders = useCallback(async () => {
    try {
      const url = statusFilter ? `/api/purchase-orders?status=${statusFilter}` : "/api/purchase-orders";
      const data = await clientApi<PurchaseOrder[]>(url);
      setOrders(data);
    } catch (e) {
      setError(errorMessage(e, "Failed to load purchase orders"));
    } finally {
      setLoading(false);
    }
  }, [statusFilter]);

  useEffect(() => { fetchOrders(); }, [fetchOrders]); // eslint-disable-line react-hooks/set-state-in-effect

  const filtered = orders.filter(o =>
    o.poNumber.toLowerCase().includes(search.toLowerCase()) ||
    o.supplierName?.toLowerCase().includes(search.toLowerCase())
  );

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
          <h1 className="text-2xl font-bold text-slate-900 dark:text-zinc-100">Purchase Orders</h1>
          <p className="text-sm text-slate-500 dark:text-zinc-400">
            Track materials and supplier orders
          </p>
        </div>
        <Button onClick={() => router.push("/purchase-orders/new")} icon={<Plus className="size-4" />}>
          New PO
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
            placeholder="Search POs..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9"
          />
        </div>
        <div className="flex flex-wrap gap-1">
          {["", "DRAFT", "APPROVED", "SENT", "RECEIVED", "BILLED"].map(status => (
            <button
              key={status}
              onClick={() => setStatusFilter(status)}
              className={cn(
                "inline-flex min-h-11 min-w-11 items-center justify-center rounded-full px-3 text-xs font-medium transition-colors",
                statusFilter === status
                  ? "bg-primary-100 text-primary-700 dark:bg-primary-900/40 dark:text-primary-300"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-zinc-800 dark:text-zinc-400 dark:hover:bg-zinc-700",
              )}
            >
              {status || "All"}
            </button>
          ))}
        </div>
      </div>

      {/* List */}
      {filtered.length === 0 ? (
        <div className="text-center py-12">
          <FileText className="mx-auto size-12 text-slate-300 dark:text-zinc-600" />
          <p className="mt-3 text-sm text-slate-500 dark:text-zinc-400">
            {search || statusFilter ? "No POs match your filters" : "No purchase orders yet"}
          </p>
          {!search && !statusFilter && (
            <Button
              variant="secondary"
              className="mt-3"
              onClick={() => router.push("/purchase-orders/new")}
              icon={<Plus className="size-4" />}
            >
              Create your first PO
            </Button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-slate-200 rounded-lg border border-slate-200 dark:divide-zinc-700 dark:border-zinc-700">
          {filtered.map(po => {
            const cfg = STATUS_CONFIG[po.status] ?? STATUS_CONFIG.DRAFT;
            const StatusIcon = cfg.icon;
            return (
              <Link
                key={po.id}
                href={`/purchase-orders/${po.id}`}
                className="group flex items-center justify-between gap-4 px-4 py-3 hover:bg-slate-50 dark:hover:bg-zinc-800/50 cursor-pointer"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-medium text-slate-900 dark:text-zinc-100">
                      {po.poNumber}
                    </span>
                    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", cfg.color)}>
                      <StatusIcon className="size-3" />
                      {cfg.label}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-3 text-xs text-slate-500 dark:text-zinc-400">
                    {po.supplierName && <span>{po.supplierName}</span>}
                    <span>{penceToInputString(po.totalPence)}</span>
                    {po.requiredDate && (
                      <span className="inline-flex items-center gap-1">
                        <Clock className="size-3" />
                        Due {new Date(po.requiredDate).toLocaleDateString("en-GB")}
                      </span>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </div>
  );
}
