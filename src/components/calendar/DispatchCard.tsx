"use client";

import { useDraggable } from "@dnd-kit/core";
import { GripVertical, Clock, MapPin, User } from "lucide-react";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/format";
import type { CalendarItem } from "@/server/calendar";
import type { CalendarEventStatus } from "@prisma/client";
import { TimerWidget } from "@/components/time-tracking/TimerWidget";

const STATUS_LABELS: Record<CalendarEventStatus, string> = {
  SCHEDULED: "Scheduled",
  EN_ROUTE: "En Route",
  ON_SITE: "On Site",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

const STATUS_CHIP: Record<CalendarEventStatus, string> = {
  SCHEDULED: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
  EN_ROUTE: "bg-blue-100 text-blue-700 border-blue-200 dark:bg-blue-950 dark:text-blue-400 dark:border-blue-800",
  ON_SITE: "bg-amber-100 text-amber-700 border-amber-200 dark:bg-amber-950 dark:text-amber-400 dark:border-amber-800",
  COMPLETED: "bg-green-100 text-green-700 border-green-200 dark:bg-green-950 dark:text-green-400 dark:border-green-800",
  CANCELLED: "bg-red-100 text-red-700 border-red-200 dark:bg-red-950 dark:text-red-400 dark:border-red-800",
};

const STATUS_DOT: Record<CalendarEventStatus, string> = {
  SCHEDULED: "bg-slate-400",
  EN_ROUTE: "bg-blue-500",
  ON_SITE: "bg-amber-500",
  COMPLETED: "bg-green-500",
  CANCELLED: "bg-red-500",
};

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
}

function formatTime(isoString: string | null | undefined): string {
  if (!isoString) return "";
  const d = new Date(isoString);
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function DispatchCard({
  event,
  onStatusChange,
  onRefresh,
  overlay,
}: {
  event: Extract<CalendarItem, { kind: "event" }>;
  onStatusChange?: (eventId: string, status: CalendarEventStatus) => void;
  onRefresh?: () => void;
  overlay?: boolean;
}) {
  const { attributes, listeners, setNodeRef, isDragging } = useDraggable({ id: event.id, disabled: overlay });

  return (
    <div
      ref={setNodeRef}
      {...attributes}
      {...listeners}
      className={cn(
        "cursor-grab rounded-lg border border-slate-200 dark:border-zinc-800 border-l-4 bg-white dark:bg-zinc-900 p-3 shadow-sm transition-shadow hover:shadow-md active:cursor-grabbing",
        event.status === "SCHEDULED" && "border-l-slate-400",
        event.status === "EN_ROUTE" && "border-l-blue-400",
        event.status === "ON_SITE" && "border-l-amber-400",
        event.status === "COMPLETED" && "border-l-green-400",
        event.status === "CANCELLED" && "border-l-red-400",
        isDragging && "opacity-40",
        overlay && "rotate-2 shadow-lg",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">{event.title}</p>
          {event.quotationId && (
            <p className="truncate text-xs text-slate-500 dark:text-zinc-500">Linked job</p>
          )}
        </div>
        <GripVertical className="size-4 shrink-0 text-slate-300 dark:text-zinc-600" aria-hidden />
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-zinc-400">
        <span className="flex items-center gap-1">
          <Clock className="size-3" aria-hidden />
          {formatDate(event.date)}
          {event.startTime ? ` ${formatTime(event.startTime)}` : ""}
        </span>
        {event.estimatedDuration && (
          <span className="flex items-center gap-1">
            <Clock className="size-3" aria-hidden />
            {formatDuration(event.estimatedDuration)}
          </span>
        )}
        {event.location && (
          <span className="flex items-center gap-1 truncate">
            <MapPin className="size-3 shrink-0" aria-hidden />
            <span className="truncate">{event.location}</span>
          </span>
        )}
        {event.assignedTo && (
          <span className="flex items-center gap-1">
            <User className="size-3" aria-hidden />
            {event.assignedTo.name}
          </span>
        )}
      </div>

      <div className="mt-2 flex items-center justify-between">
        <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 text-xs font-medium", STATUS_CHIP[event.status])}>
          <span className={cn("size-1.5 rounded-full", STATUS_DOT[event.status])} aria-hidden />
          {STATUS_LABELS[event.status]}
        </span>
        {onStatusChange && !overlay && (
          <select
            aria-label={`Change status of ${event.title}`}
            value={event.status}
            onChange={(e) => onStatusChange(event.id, e.target.value as CalendarEventStatus)}
            className="h-11 min-h-[44px] rounded border border-slate-200 dark:border-zinc-700 bg-white dark:bg-zinc-800 px-1.5 py-0.5 text-xs text-slate-600 dark:text-zinc-400"
          >
            {Object.entries(STATUS_LABELS).map(([key, label]) => (
              <option key={key} value={key}>{label}</option>
            ))}
          </select>
        )}
      </div>

      {/* Timer */}
      {!overlay && (event.status === "EN_ROUTE" || event.status === "ON_SITE") && (
        <div className="mt-2 pt-2 border-t border-slate-100 dark:border-zinc-800">
          <TimerWidget
            calendarEventId={event.id}
            compact
            onTimerStarted={onRefresh}
            onTimerStopped={onRefresh}
          />
        </div>
      )}
    </div>
  );
}

export { STATUS_LABELS, STATUS_CHIP, STATUS_DOT };
