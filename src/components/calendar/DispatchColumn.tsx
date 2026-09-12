"use client";

import { useDroppable } from "@dnd-kit/core";
import { cn } from "@/lib/cn";
import { DispatchCard, STATUS_DOT, STATUS_LABELS } from "./DispatchCard";
import type { CalendarItem } from "@/server/calendar";
import type { CalendarEventStatus } from "@prisma/client";

const COLUMN_STYLES: Record<CalendarEventStatus, { header: string; empty: string }> = {
  SCHEDULED: { header: "text-slate-700 dark:text-zinc-300", empty: "border-slate-200 dark:border-zinc-800 bg-slate-50/50" },
  EN_ROUTE: { header: "text-blue-700 dark:text-blue-400", empty: "border-blue-100 bg-blue-50/40 dark:border-blue-800 dark:bg-blue-950/30" },
  ON_SITE: { header: "text-amber-700 dark:text-amber-400", empty: "border-amber-100 bg-amber-50/40 dark:border-amber-800 dark:bg-amber-950/30" },
  COMPLETED: { header: "text-green-700 dark:text-green-400", empty: "border-green-100 bg-green-50/40 dark:border-green-800 dark:bg-green-950/30" },
  CANCELLED: { header: "text-red-700 dark:text-red-400", empty: "border-red-100 bg-red-50/40 dark:border-red-800 dark:bg-red-950/30" },
};

export function DispatchColumn({
  status,
  events,
  onStatusChange,
  onRefresh,
}: {
  status: CalendarEventStatus;
  events: Extract<CalendarItem, { kind: "event" }>[];
  onStatusChange?: (eventId: string, status: CalendarEventStatus) => void;
  onRefresh?: () => void;
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status });
  const style = COLUMN_STYLES[status];

  return (
    <div
      ref={setNodeRef}
      className={cn(
        "flex flex-col rounded-xl border bg-slate-50/40 dark:bg-zinc-800/50 transition-colors",
        isOver ? "border-primary-400 bg-primary-50/50" : "border-slate-200 dark:border-zinc-800",
      )}
    >
      <div className={cn("flex items-center gap-2 px-3 py-2.5", style.header)}>
        <span className={cn("size-2 rounded-full", STATUS_DOT[status])} aria-hidden />
        <span className="text-sm font-semibold">{STATUS_LABELS[status]}</span>
        <span className="ml-auto rounded-full bg-white dark:bg-zinc-900 px-2 py-0.5 text-xs font-medium text-slate-500 dark:text-zinc-500 shadow-sm">
          {events.length}
        </span>
      </div>
      <div className="flex flex-1 flex-col gap-2 p-2">
        {events.length === 0 ? (
          <div className={cn("flex flex-1 items-center justify-center rounded-lg border border-dashed px-3 py-6 text-center text-xs text-slate-400 dark:text-zinc-500", style.empty)}>
            {isOver ? "Drop to move here" : "No events"}
          </div>
        ) : (
          events.map((event) => (
            <DispatchCard key={event.id} event={event} onStatusChange={onStatusChange} onRefresh={onRefresh} />
          ))
        )}
      </div>
    </div>
  );
}
