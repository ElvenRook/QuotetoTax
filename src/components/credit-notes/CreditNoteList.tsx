"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Plus, Search, FileText, ChevronLeft, ChevronRight } from "lucide-react";
import { Card, EmptyState, InvoiceStatusBadge, INVOICE_STATUS_LABELS } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/inputs";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { clientApi, errorMessage } from "@/lib/client-api";
import type { InvoiceDto } from "@/server/invoices";
import type { InvoiceStatus } from "@prisma/client";

const STATUSES: InvoiceStatus[] = ["DRAFT", "ISSUED", "VOID"];
const PAGE_SIZE = 10;

const rowAccent: Record<InvoiceStatus, string> = {
  DRAFT: "border-l-slate-200",
  SENT: "border-l-blue-400",
  PARTIAL: "border-l-violet-400",
  PAID: "border-l-green-400",
  OVERDUE: "border-l-red-400",
  VOID: "border-l-slate-200",
  ISSUED: "border-l-emerald-400",
};

interface ListResult {
  items: InvoiceDto[];
  total: number;
  page: number;
  limit: number;
}

export function CreditNoteList() {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState<InvoiceStatus | "">("");
  const [sort, setSort] = useState<string>("updated");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<ListResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const cancelledRef = useRef(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q) params.set("q", q);
      if (status) params.set("status", status);
      params.set("page", String(page));
      params.set("limit", String(PAGE_SIZE));
      params.set("sort", sort);
      const result = await clientApi<ListResult>(`/api/credit-notes?${params}`);
      if (cancelledRef.current) return;
      setData(result);
    } catch (e) {
      if (cancelledRef.current) return;
      setError(errorMessage(e, "Failed to load credit notes"));
    } finally {
      if (cancelledRef.current) return;
      setLoading(false);
    }
  }, [q, status, sort, page]);

  useEffect(() => {
    cancelledRef.current = false;
    async function run() {
      await load();
    }
    void run();
    return () => { cancelledRef.current = true; };
  }, [load]);

  const totalPages = data ? Math.ceil(data.total / PAGE_SIZE) : 0;

  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <h1 className="text-xl font-bold text-slate-900">Credit Notes</h1>
        <Link href="/credit-notes/new">
          <Button size="sm">
            <Plus className="mr-1.5 size-4" aria-hidden /> New credit note
          </Button>
        </Link>
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400" aria-hidden />
          <Input
            placeholder="Search credit notes..."
            value={q}
            onChange={(e) => { setQ(e.target.value); setPage(1); }}
            className="pl-9"
          />
        </div>
        <Select
          value={status}
          onChange={(e) => { setStatus(e.target.value as InvoiceStatus | ""); setPage(1); }}
          className="w-full sm:w-40"
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>{INVOICE_STATUS_LABELS[s]}</option>
          ))}
        </Select>
        <Select
          value={sort}
          onChange={(e) => { setSort(e.target.value); setPage(1); }}
          className="w-full sm:w-40"
        >
          <option value="updated">Last updated</option>
          <option value="created">Date created</option>
          <option value="value">Value</option>
        </Select>
      </div>

      {error ? (
        <Card className="p-4 text-sm text-red-600">{error}</Card>
      ) : loading && !data ? (
        <Card className="p-8 text-center text-sm text-slate-500">Loading credit notes...</Card>
      ) : data && data.items.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-8 text-slate-400" />}
          title="No credit notes found"
          description={q || status ? "Try adjusting your filters" : "Create your first credit note to get started"}
        />
      ) : data ? (
        <>
          <div className="space-y-2">
            {data.items.map((cn) => (
              <div
                key={cn.id}
                role="link"
                tabIndex={0}
                onClick={() => router.push(`/credit-notes/${cn.id}`)}
                onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); router.push(`/credit-notes/${cn.id}`); } }}
                className={`block rounded-lg border border-slate-200 bg-white p-4 transition hover:shadow-sm cursor-pointer ${rowAccent[cn.status] ?? "border-l-slate-200"} border-l-4`}
              >
                <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-sm font-semibold text-slate-900">{cn.invoiceNumber}</span>
                      <InvoiceStatusBadge status={cn.status} />
                    </div>
                    <p className="mt-1 truncate text-sm text-slate-600">{cn.title}</p>
                    <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-slate-500">
                      {cn.creditNoteOfNumber ? (
                        <Link href={`/invoices/${cn.creditNoteOfId}`} className="hover:text-slate-700 hover:underline" onClick={(e) => e.stopPropagation()}>
                          Against: {cn.creditNoteOfNumber}
                        </Link>
                      ) : null}
                      {cn.creditNoteReason ? (
                        <span>Reason: {cn.creditNoteReason}</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-semibold text-emerald-600">{formatPenceAsGBP(cn.grandTotalPence)}</p>
                    <p className="mt-0.5 text-xs text-slate-500">{formatDate(cn.createdAt)}</p>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {totalPages > 1 ? (
            <div className="flex items-center justify-between pt-2">
              <p className="text-xs text-slate-500">
                Page {data.page} of {totalPages} ({data.total} credit notes)
              </p>
              <div className="flex gap-1">
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  <ChevronLeft className="size-4" aria-hidden />
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                >
                  <ChevronRight className="size-4" aria-hidden />
                </Button>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}
