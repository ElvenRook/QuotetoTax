"use client";

import { useEffect, useState, useRef } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Plus, Search, FileText, Pencil, Trash2, LayoutGrid, LayoutList, Check, Clock, RefreshCw, User } from "lucide-react";
import { Card, EmptyState, Spinner, PageHeader, StatusBadge, QUOTE_STATUS_LABELS } from "@/components/ui/display";
import { Input, Select } from "@/components/ui/inputs";
import { Button } from "@/components/ui/Button";
import { useConfirm } from "@/components/ui/ConfirmDialog";
import { QuotationBoard } from "./QuotationBoard";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { clientApi } from "@/lib/client-api";
import { authClient } from "@/lib/auth-client";
import type { QuoteDto } from "@/server/quotations";
import type { QuoteStatus } from "@prisma/client";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { useRealtimeSync } from "@/components/ui/useRealtimeSync";

const STATUSES: QuoteStatus[] = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED", "ARCHIVED"];
const PAGE_SIZE = 10;

const rowAccent: Record<QuoteStatus, string> = {
  DRAFT: "border-l-slate-200",
  SENT: "border-l-blue-400",
  ACCEPTED: "border-l-green-400",
  REJECTED: "border-l-red-400",
  EXPIRED: "border-l-amber-400",
  ARCHIVED: "border-l-slate-200",
};

interface ListResult {
  items: QuoteDto[];
  total: number;
  page: number;
  limit: number;
}

export function QuotationList() {
  const router = useRouter();
  const confirmAction = useConfirm();
  const searchParams = useSearchParams();

  const [q, setQ] = useState(searchParams.get("q") ?? "");
  const statusParam = searchParams.get("status") ?? "";
  const [status, setStatus] = useState<QuoteStatus | "">(
    (STATUSES as readonly string[]).includes(statusParam) ? (statusParam as QuoteStatus) : "",
  );
  const [sort, setSort] = useState<string>(searchParams.get("sort") ?? "updated");
  const [page, setPage] = useState(parseInt(searchParams.get("page") ?? "1", 10));
  const [view, setView] = useState<"list" | "board">(searchParams.get("view") === "board" ? "board" : "list");
  const [mineOnly, setMineOnly] = useState(searchParams.get("mine") === "1");
  const [priceFixDays, setPriceFixDays] = useState(30);
  const { data: session } = authClient.useSession();
  const currentUserId = session?.user?.id;

  useEffect(() => {
    clientApi<{ settings: { priceFixPeriodDays: number } }>("/api/business")
      .then((d) => setPriceFixDays(d.settings?.priceFixPeriodDays ?? 30))
      .catch(() => {});
  }, []);
  const [copied, setCopied] = useState(false);
  const listTabRef = useRef<HTMLButtonElement>(null);
  const boardTabRef = useRef<HTMLButtonElement>(null);

  const { data, error, refetch } = useAsyncData<ListResult>(
    async (signal) => {
      const params = new URLSearchParams({ limit: String(PAGE_SIZE) });
      if (q) params.set("q", q);
      if (status) params.set("status", status);
      if (mineOnly && currentUserId) params.set("createdById", currentUserId);
      params.set("sort", sort);
      params.set("page", String(page));
      return clientApi<ListResult>(`/api/quotations?${params.toString()}`, { signal });
    },
    [q, status, sort, page, mineOnly, currentUserId],
  );
  useRefreshOnFocus(refetch);
  useRealtimeSync(refetch, ["quotations"]);

  function syncUrl() {
    const params = new URLSearchParams();
    if (q) params.set("q", q);
    if (status) params.set("status", status);
    if (sort !== "updated") params.set("sort", sort);
    if (page > 1) params.set("page", String(page));
    if (view !== "list") params.set("view", view);
    if (mineOnly) params.set("mine", "1");
    const qs = params.toString();
    const href = qs ? `/quotations?${qs}` : "/quotations";
    router.replace(href, { scroll: false });
    void navigator.clipboard?.writeText(`${window.location.origin}${href}`);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 2000);
  }

  async function archive(id: string, title: string) {
    if (!await confirmAction({ title: `Archive "${title}"?`, message: `Archive "${title}"? It will be hidden from the active list but kept on record.`, variant: "danger", confirmLabel: "Archive" })) return;
    try {
      await clientApi(`/api/quotations/${id}`, { method: "DELETE" });
      refetch();
    } catch {
      // Error handled by useAsyncData
    }
  }

  const totalPages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;

  function priceFixStatus(quote: QuoteDto): "expired" | "expiring" | "ok" | null {
    if (!quote.issuedAt || quote.status === "DRAFT" || quote.status === "REJECTED") return null;
    const issued = new Date(quote.issuedAt);
    const deadline = new Date(issued);
    deadline.setDate(deadline.getDate() + priceFixDays);
    const now = new Date();
    if (now > deadline) return "expired";
    const daysLeft = Math.ceil((deadline.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
    if (daysLeft <= 7) return "expiring";
    return "ok";
  }

  return (
    <div>
      <PageHeader
        title="Quotations"
        description={data ? `${data.total} quotation${data.total === 1 ? "" : "s"}` : "Your quotation history."}
        icon={<FileText className="size-5" aria-hidden />}
        actions={
          <Link href="/quotations/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
            <Plus className="size-4" aria-hidden /> New quotation
          </Link>
        }
      />

      <div className="mt-6">
        <div
          role="tablist"
          aria-label="Quotation view"
          className="inline-flex rounded-lg border border-slate-200 dark:border-zinc-800 bg-slate-100 dark:bg-zinc-800 p-0.5"
          onKeyDown={(e) => {
            if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
            e.preventDefault();
            const next = view === "list" ? "board" : "list";
            setView(next);
            (next === "list" ? listTabRef : boardTabRef).current?.focus();
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={view === "list"}
            ref={listTabRef}
            tabIndex={view === "list" ? 0 : -1}
            onClick={() => setView("list")}
            className={cn(
              "flex h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
              view === "list" ? "bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 shadow-sm" : "text-slate-500 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-300",
            )}
          >
            <LayoutList className="size-4" aria-hidden /> List
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === "board"}
            ref={boardTabRef}
            tabIndex={view === "board" ? 0 : -1}
            onClick={() => setView("board")}
            className={cn(
              "flex h-11 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors",
              view === "board" ? "bg-white dark:bg-zinc-900 text-slate-900 dark:text-zinc-100 shadow-sm" : "text-slate-500 dark:text-zinc-500 hover:text-slate-700 dark:hover:text-zinc-300",
            )}
          >
            <LayoutGrid className="size-4" aria-hidden /> Board
          </button>
        </div>
      </div>

      {view === "board" ? (
        <div className="mt-4">
          <QuotationBoard filterStatus={status} />
        </div>
      ) : (
        <>
          <div className="mt-6 grid gap-3 sm:grid-cols-[1fr_auto_auto]">
        <div className="relative">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-slate-400 dark:text-zinc-500" aria-hidden />
          <Input
            aria-label="Search quotations"
            placeholder="Search by title, number, client…"
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              setPage(1);
            }}
            className="pl-9"
          />
        </div>
        <Select
          aria-label="Filter by status"
          value={status}
          onChange={(e) => {
            setStatus(e.target.value as QuoteStatus | "");
            setPage(1);
          }}
          className="min-w-[150px]"
        >
          <option value="">All active</option>
          {STATUSES.map((s) => (
            <option key={s} value={s}>
              {QUOTE_STATUS_LABELS[s]}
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

      <button type="button" onClick={syncUrl} className="mt-2 inline-flex min-h-11 items-center gap-1.5 px-1 text-xs text-slate-400 dark:text-zinc-500 underline-offset-2 hover:underline">
        {copied ? (
          <>
            <Check className="size-3.5 text-green-600" aria-hidden /> Link copied
          </>
        ) : (
          "Copy link to this view"
        )}
      </button>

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
            icon={<FileText className="size-8" />}
            title={q || status ? "No quotations match your filters" : "No quotations yet"}
            description={
              q || status
                ? "Try clearing the search or status filter."
                : "Create your first quotation — it will appear here."
            }
            action={
              !q && !status ? (
                <Link href="/quotations/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
                  <Plus className="size-4" aria-hidden /> New quotation
                </Link>
              ) : undefined
            }
          />
        ) : (
          <>
            <Card className="animate-fade-in divide-y divide-slate-100 dark:divide-zinc-800">
              {data.items.map((quote) => (
                <div key={quote.id} className={cn("flex flex-wrap items-center gap-x-4 gap-y-1 border-l-4 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-zinc-800", rowAccent[quote.status])}>
                  <Link href={`/quotations/${quote.id}`} className="min-w-0 flex-1 transition-colors hover:opacity-80">
                    <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">{quote.title || quote.quoteNumber}</p>
                    <p className="text-xs text-slate-500 dark:text-zinc-500">
                      {quote.quoteNumber}
                      {quote.sourceQuotationId ? (
                        <span className="ml-1 inline-flex items-center gap-0.5 text-slate-400 dark:text-zinc-500"><RefreshCw className="size-2.5" aria-hidden /> re-quote</span>
                      ) : null}
                      {" · "}{quote.client ? quote.client.companyName || quote.client.name : "No client"} · updated {formatDate(quote.updatedAt)}
                    </p>
                  </Link>
                  {quote.grandTotalPence !== null ? (
                    <span className="text-sm font-semibold text-slate-900 dark:text-zinc-100">{formatPenceAsGBP(quote.grandTotalPence)}</span>
                  ) : null}
                  {(() => {
                    const fixStatus = priceFixStatus(quote);
                    if (!fixStatus) return null;
                    if (fixStatus === "expired") {
                      return <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-700"><Clock className="size-3" aria-hidden /> Prices expired</span>;
                    }
                    if (fixStatus === "expiring") {
                      return <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2 py-0.5 text-xs font-medium text-amber-600"><Clock className="size-3" aria-hidden /> Prices expiring</span>;
                    }
                    return null;
                  })()}
                  <StatusBadge status={quote.status} />
                  <div className="flex items-center gap-1">
                    <Link
                      href={`/quotations/${quote.id}`}
                      className="flex size-11 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-500 hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
                      aria-label={`Edit ${quote.title || quote.quoteNumber}`}
                    >
                      <Pencil className="size-4" aria-hidden />
                    </Link>
                    <button
                      onClick={() => archive(quote.id, quote.title || quote.quoteNumber)}
                      className="flex size-11 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-500 hover:bg-red-50 hover:text-red-600"
                      aria-label={`Archive ${quote.title || quote.quoteNumber}`}
                    >
                      <Trash2 className="size-4" aria-hidden />
                    </button>
                  </div>
                </div>
              ))}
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
        </>
      )}
    </div>
  );
}
