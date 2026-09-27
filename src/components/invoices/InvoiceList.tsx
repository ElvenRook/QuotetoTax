"use client";

import { useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Plus, Search, ReceiptText, Pencil, User } from "lucide-react";
import { Card, EmptyState, Spinner, PageHeader, InvoiceStatusBadge } from "@/components/ui/display";
import { Input, Select } from "@/components/ui/inputs";
import { Button } from "@/components/ui/Button";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { clientApi } from "@/lib/client-api";
import { authClient } from "@/lib/auth-client";
import { ReminderBadge } from "./ReminderPanel";
import { JobSsotNote } from "./JobSsotNote";
import { ButtonTooltip } from "@/components/ui/Tooltip";
import type { InvoiceDto } from "@/server/invoices";
import type { InvoiceStatus } from "@prisma/client";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { useRealtimeSync } from "@/components/ui/useRealtimeSync";

const STATUSES: InvoiceStatus[] = ["DRAFT", "SENT", "PARTIAL", "PAID", "OVERDUE", "VOID", "ISSUED"];
const TYPES = ["", "INVOICE", "CREDIT_NOTE"] as const;
const TYPE_LABELS: Record<string, string> = { "": "All types", INVOICE: "Invoices", CREDIT_NOTE: "Credit notes" };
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

export function InvoiceList() {
  const searchParams = useSearchParams();

  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const statusParam = searchParams.get("status") ?? "";
  const [status, setStatus] = useState<InvoiceStatus | "">(
    (STATUSES as readonly string[]).includes(statusParam) ? (statusParam as InvoiceStatus) : "",
  );
  const typeParam = searchParams.get("type") ?? "";
  const [type, setType] = useState<string>(
    ["INVOICE", "CREDIT_NOTE"].includes(typeParam) ? typeParam : "",
  );
  const [sort, setSort] = useState<string>(searchParams.get("sort") ?? "updated");
  const [page, setPage] = useState(parseInt(searchParams.get("page") ?? "1", 10));
  const [mineOnly, setMineOnly] = useState(searchParams.get("mine") === "1");
  const { data: session } = authClient.useSession();
  const currentUserId = session?.user?.id;

  const { data, error, refetch } = useAsyncData<ListResult>(
    async (signal) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (q) params.set("q", q);
      if (status) params.set("status", status);
      if (type) params.set("type", type);
      if (mineOnly && currentUserId) params.set("createdById", currentUserId);
      params.set("sort", sort);
      params.set("page", String(page));
      return clientApi<ListResult>(`/api/invoices?${params.toString()}`, { signal });
    },
    [q, status, type, sort, page, mineOnly, currentUserId],
  );
  useRefreshOnFocus(refetch);
  useRealtimeSync(refetch, ["invoices"]);

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  return (
    <div>
      <PageHeader
        title="Invoices"
        description={data ? `${data.total} invoice${data.total === 1 ? "" : "s"}` : "Invoice accepted work and track payments."}
        icon={<ReceiptText className="size-5" aria-hidden />}
        actions={
          <ButtonTooltip label="Invoices are created from Jobs - add costs on the job first for a true total." align="end" side="bottom">
            <Link href="/invoices/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
              <Plus className="size-4" aria-hidden /> New invoice
            </Link>
          </ButtonTooltip>
        }
      />

      <JobSsotNote className="mt-4" />

      <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto_auto_auto]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400 dark:text-zinc-500" aria-hidden />
          <Input
            aria-label="Search invoices"
            placeholder="Search by number, title, client…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            className="pl-9"
          />
        </div>
        <Select
          aria-label="Filter by type"
          value={type}
          onChange={(e) => {
            setType(e.target.value);
            setPage(1);
          }}
          className="min-w-[130px]"
        >
          {TYPES.map((t) => (
            <option key={t} value={t}>
              {TYPE_LABELS[t]}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as InvoiceStatus | "");
            setPage(1);
          }}
          className="min-w-[150px]"
        >
          <option value="">All statuses</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {s === "DRAFT" ? "Draft" : s === "SENT" ? "Sent" : s === "PARTIAL" ? "Part paid" : s === "PAID" ? "Paid" : s === "OVERDUE" ? "Overdue" : "Void"}
            </option>
          ))}
        </Select>
        <Select
          aria-label="Sort by"
          value={sort}
          onChange={(e) => {
            setSort(e.target.value);
            setPage(1);
          }}
          className="min-w-[140px]"
        >
          <option value="updated">Recently updated</option>
          <option value="created">Newest</option>
          <option value="value">Highest value</option>
        </Select>
        {currentUserId ? (
          <Button
            type="button"
            variant={mineOnly ? "primary" : "secondary"}
            size="md"
            onClick={() => { setMineOnly(!mineOnly); setPage(1); }}
            className="gap-1.5"
          >
            <User className="size-3.5" aria-hidden />
            Mine
          </Button>
        ) : null}
      </div>

      <div className="mt-4">
        {!data ? (
          error ? (
            <div className="rounded-lg bg-red-50 px-4 py-8 text-center">
              <p role="alert" className="text-sm text-red-700">{error}</p>
              <Button
                variant="secondary"
                size="md"
                className="mt-3"
                onClick={() => {
                  refetch();
                }}
              >
                Try again
              </Button>
            </div>
          ) : (
            <div className="flex justify-center py-16">
              <Spinner />
            </div>
          )
        ) : data.items.length === 0 ? (
          <EmptyState
            icon={<ReceiptText className="size-8" />}
            title={q || status || type ? "No invoices match your filters" : "No invoices yet"}
            description={
              q || status || type
                ? "Try clearing the search or filter."
                : "Invoices appear here. Create them from a job — that is where costs are added, so the total is real."
            }
            action={
              !q && !status && !type ? (
                <ButtonTooltip label="Invoices are created from Jobs - add costs on the job first for a true total.">
                  <Link href="/invoices/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
                    <Plus className="size-4" aria-hidden /> New invoice
                  </Link>
                </ButtonTooltip>
              ) : undefined
            }
          />
        ) : (
          <>
            <Card className="animate-fade-in divide-y divide-slate-100 dark:divide-zinc-800">
              {data.items.map((inv) => {
                const isCn = inv.type === "CREDIT_NOTE";
                const detailHref = isCn ? `/credit-notes/${inv.id}` : `/invoices/${inv.id}`;
                return (
                <div key={inv.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 border-l-4 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-zinc-800", rowAccent[inv.status])}>
                  <Link href={detailHref} className="min-w-0 flex-1 transition-colors hover:opacity-80">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">{inv.title || inv.invoiceNumber}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-500">
                      {inv.invoiceNumber} · {inv.client ? inv.client.companyName || inv.client.name : "No client"} · {isCn ? `issued ${formatDate(inv.issuedAt)}` : `due ${formatDate(inv.dueAt)}`}
                    </p>
                  </Link>
                  <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(inv.grandTotalPence)}</span>
                  {inv.status !== "DRAFT" && inv.status !== "VOID" && inv.outstandingPence > 0 ? (
                    <span className="text-xs font-medium text-red-600">{formatPenceAsGBP(inv.outstandingPence)} outstanding</span>
                  ) : null}
                  {(inv.status === "OVERDUE" || inv.status === "SENT" || inv.status === "PARTIAL") ? (
                    <ReminderBadge invoiceId={inv.id} />
                  ) : null}
                  <InvoiceStatusBadge status={inv.status} />
                  {inv.creditNotes && inv.creditNotes.length > 0 ? (
                    <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-medium text-emerald-700 ring-1 ring-emerald-200">
                      {inv.creditNotes.length} CN
                    </span>
                  ) : null}
                  {isCn && inv.creditNoteOfNumber ? (
                    <span className="text-[10px] text-slate-400 dark:text-zinc-500">vs {inv.creditNoteOfNumber}</span>
                  ) : null}
                  <Link
                    href={detailHref}
                    className="flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-500 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                    aria-label={`Open ${inv.title || inv.invoiceNumber}`}
                  >
                    <Pencil className="size-4" aria-hidden />
                  </Link>
                </div>
                );
              })}
            </Card>

            {totalPages > 1 ? (
              <div className="mt-4 flex items-center justify-between">
                <Button variant="secondary" size="md" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}>
                  Previous
                </Button>
                <span className="text-sm text-slate-500 dark:text-zinc-500">
                  Page {page} of {totalPages}
                </span>
                <Button variant="secondary" size="md" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>
                  Next
                </Button>
              </div>
            ) : null}
          </>
        )}

        {error ? (
          <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}