"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { FileText, GripVertical, Plus } from "lucide-react";
import { EmptyState, Spinner, StatusBadge, QUOTE_STATUS_LABELS } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/inputs";
import { formatPenceAsGBP } from "@/lib/money";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/cn";
import { clientApi, errorMessage } from "@/lib/client-api";
import type { QuoteDto } from "@/server/quotations";
import type { QuoteStatus } from "@prisma/client";

type BoardStatus = Exclude<QuoteStatus, "ARCHIVED">;

const BOARD_STATUSES: BoardStatus[] = ["DRAFT", "SENT", "ACCEPTED", "REJECTED", "EXPIRED"];

const COLUMN_STYLES: Record<BoardStatus, { header: string; dot: string; accent: string; empty: string }> = {
  DRAFT: { header: "text-slate-700", dot: "bg-slate-400", accent: "border-l-slate-300", empty: "border-slate-200 bg-slate-50/50" },
  SENT: { header: "text-blue-700", dot: "bg-blue-500", accent: "border-l-blue-400", empty: "border-blue-100 bg-blue-50/40" },
  ACCEPTED: { header: "text-green-700", dot: "bg-green-500", accent: "border-l-green-400", empty: "border-green-100 bg-green-50/40" },
  REJECTED: { header: "text-red-700", dot: "bg-red-500", accent: "border-l-red-400", empty: "border-red-100 bg-red-50/40" },
  EXPIRED: { header: "text-amber-700", dot: "bg-amber-500", accent: "border-l-amber-400", empty: "border-amber-100 bg-amber-50/40" },
};

interface BoardResult {
  items: QuoteDto[];
  total: number;
}

export function QuotationBoard({ filterStatus }: { filterStatus?: QuoteStatus | "" }) {
  const [data, setData] = useState<BoardResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [active, setActive] = useState<QuoteDto | null>(null);

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor),
  );

  const cancelledRef = useRef(false);

  const load = useCallback(async () => {
    try {
      const params = new URLSearchParams({ limit: "100", sort: "updated" });
      const body = await clientApi<BoardResult>(`/api/quotations?${params.toString()}`);
      if (cancelledRef.current) return;
      setData({
        total: body?.total ?? 0,
        items: (body?.items ?? []).filter((i) => i.status !== "ARCHIVED"),
      });
      setError(null);
    } catch (e) {
      if (cancelledRef.current) return;
      setError(errorMessage(e, "Failed to load quotations"));
    }
  }, []);

  useEffect(() => {
    cancelledRef.current = false;
    async function run() {
      await load();
    }
    void run();
    return () => { cancelledRef.current = true; };
  }, [load]);

  // Keep the board fresh when the tab becomes active again (matches ClientList).
  useEffect(() => {
    const refresh = () => void load();
    window.addEventListener("pageshow", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.removeEventListener("pageshow", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [load]);

  async function move(quote: QuoteDto, to: QuoteStatus) {
    if (quote.status === to) return;
    const from = quote.status;
    setActionError(null);
    setData((d) =>
      d ? { ...d, items: d.items.map((i) => (i.id === quote.id ? { ...i, status: to } : i)) } : d,
    );
    try {
      await clientApi(`/api/quotations/${quote.id}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: to }),
      });
    } catch (e) {
      const msg = errorMessage(e, "Could not update status");
      setData((d) =>
        d ? { ...d, items: d.items.map((i) => (i.id === quote.id ? { ...i, status: from } : i)) } : d,
      );
      setActionError(msg);
    }
  }

  function onDragStart(event: DragStartEvent) {
    setActive(data?.items.find((i) => i.id === event.active.id) ?? null);
  }

  function onDragEnd(event: DragEndEvent) {
    setActive(null);
    const { active: a, over } = event;
    if (!over) return;
    const to = String(over.id);
    if (!(BOARD_STATUSES as readonly string[]).includes(to)) return;
    const quote = data?.items.find((i) => i.id === a.id);
    if (quote) void move(quote, to as BoardStatus);
  }

  const items = data?.items ?? [];
  const filterIsBoardStatus = filterStatus ? (BOARD_STATUSES as readonly string[]).includes(filterStatus) : false;
  const visibleItems = filterIsBoardStatus ? items.filter((i) => i.status === filterStatus) : items;
  const byStatus = (status: QuoteStatus) => visibleItems.filter((i) => i.status === status);

  return (
    <div className="animate-fade-in">
      {actionError ? (
        <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {actionError}
        </p>
      ) : null}

      {error && !data ? (
        <div className="mt-4 rounded-lg bg-red-50 px-4 py-8 text-center">
          <p role="alert" className="text-sm text-red-700">{error}</p>
          <Button
            variant="secondary"
            size="md"
            className="mt-3"
            onClick={() => {
              setError(null);
              void load();
            }}
          >
            Try again
          </Button>
        </div>
      ) : error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}

      {data && !filterStatus && data.total > 100 ? (
        <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Showing the 100 most recently updated quotations — use the list view to browse the full history.
        </p>
      ) : null}

      {filterStatus && !filterIsBoardStatus ? (
        <p className="mt-4 rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600">
          The board shows active quotations only. Switch to the list view to see{" "}
          {QUOTE_STATUS_LABELS[filterStatus as QuoteStatus] ?? "archived"} quotations.
        </p>
      ) : null}

      {filterIsBoardStatus ? (
        <p className="mb-3 rounded-lg bg-slate-50 px-3 py-2 text-xs text-slate-600">
          Filtered to {QUOTE_STATUS_LABELS[filterStatus as QuoteStatus]}.
          <Link href="/quotations?view=board" className="ml-1 font-medium text-primary-700 underline-offset-2 hover:underline">
            Clear filter
          </Link>
        </p>
      ) : null}

      {!data ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<FileText className="size-8" />}
          title="No quotations yet"
          description="Create your first quotation to see it move through the pipeline here."
          action={
            <Link href="/quotations/new" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
              <Plus className="size-4" aria-hidden /> New quotation
            </Link>
          }
        />
      ) : (
        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
          <div className="grid grid-cols-1 gap-3 overflow-x-auto pb-2 sm:grid-cols-2 lg:grid-cols-5">
            {BOARD_STATUSES.map((status) => (
              <Column
                key={status}
                status={status}
                quotes={byStatus(status)}
                onMove={move}
                style={COLUMN_STYLES[status]}
              />
            ))}
          </div>
          <DragOverlay>{active ? <BoardCard quote={active} style={COLUMN_STYLES[active.status as BoardStatus]} overlay /> : null}</DragOverlay>
        </DndContext>
      )}
    </div>
  );
}

function Column({
  status,
  quotes,
  onMove,
  style,
}: {
  status: QuoteStatus;
  quotes: QuoteDto[];
  onMove: (q: QuoteDto, to: QuoteStatus) => void;
  style: (typeof COLUMN_STYLES)[BoardStatus];
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex flex-col rounded-xl border bg-slate-50/40 transition-colors",
        isOver ? "border-primary-400 bg-primary-50/50" : "border-slate-200",
      )}
    >
      <div className={cn("flex items-center gap-2 px-3 py-2.5", style.header)}>
        <span className={cn("size-2 rounded-full", style.dot)} aria-hidden />
        <span className="text-sm font-semibold">{QUOTE_STATUS_LABELS[status]}</span>
        <span className="ml-auto rounded-full bg-white px-2 py-0.5 text-xs font-medium text-slate-500 shadow-sm">{quotes.length}</span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-2">
        {quotes.length === 0 ? (
          <div className={cn("flex flex-1 items-center justify-center rounded-lg border border-dashed px-3 py-6 text-center text-xs text-slate-400", style.empty)}>
            {isOver ? "Drop to move here" : "No quotes"}
          </div>
        ) : (
          quotes.map((q) => <BoardCard key={q.id} quote={q} style={style} onMove={onMove} />)
        )}
      </div>
    </div>
  );
}

function BoardCard({
  quote,
  style,
  onMove,
  overlay,
}: {
  quote: QuoteDto;
  style: (typeof COLUMN_STYLES)[BoardStatus];
  onMove?: (q: QuoteDto, to: QuoteStatus) => void;
  overlay?: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: quote.id, disabled: overlay });

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={cn(
        "cursor-grab rounded-lg border border-slate-200 border-l-4 bg-white p-3 shadow-sm transition-shadow hover:shadow-md active:cursor-grabbing",
        style.accent,
        isDragging && "opacity-40",
        overlay && "rotate-2 shadow-lg",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <Link
          href={`/quotations/${quote.id}`}
          className="min-w-0 flex-1"
          onClick={(e) => {
            if (isDragging) e.preventDefault();
          }}
        >
          <p className="truncate text-sm font-medium text-slate-900">{quote.title || "Untitled quotation"}</p>
          <p className="truncate text-xs text-slate-500">
            {quote.quoteNumber}
            {quote.sourceQuotationId ? (
              <span className="ml-1 text-slate-400">(re-quote)</span>
            ) : null}
            {quote.client ? ` · ${quote.client.companyName || quote.client.name}` : ""}
          </p>
        </Link>
        <GripVertical className="size-4 shrink-0 text-slate-300" aria-hidden />
      </div>
      <div className="mt-2 flex items-center justify-between gap-2">
        <span className="text-sm font-semibold text-slate-900">
          {quote.grandTotalPence !== null ? formatPenceAsGBP(quote.grandTotalPence) : "—"}
        </span>
        <span className="text-xs text-slate-400">{formatDate(quote.updatedAt)}</span>
      </div>
      {onMove && !overlay ? (
        <div className="mt-2 border-t border-slate-100 pt-2">
          <Select
            aria-label={`Move ${quote.title || quote.quoteNumber} to…`}
            value={quote.status}
            onChange={(e) => onMove(quote, e.target.value as QuoteStatus)}
            className="h-11 min-h-[44px] py-2 text-xs"
          >
            {BOARD_STATUSES.map((s) => (
              <option key={s} value={s}>
                Move to {QUOTE_STATUS_LABELS[s].toLowerCase()}
              </option>
            ))}
          </Select>
        </div>
      ) : (
        <div className="mt-2">
          <StatusBadge status={quote.status} />
        </div>
      )}
    </div>
  );
}
