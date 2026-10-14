"use client";

import Link from "next/link";
import { CalendarDays, Clock, ArrowRight, MapPin, User } from "lucide-react";
import { Card, Spinner } from "@/components/ui/display";
import { clientApi } from "@/lib/client-api";
import { cn } from "@/lib/cn";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import type { CalendarItem } from "@/server/calendar";
import type { CalendarEventStatus } from "@prisma/client";

const STATUS_DOT: Record<CalendarEventStatus, string> = {
  SCHEDULED: "bg-slate-400",
  EN_ROUTE: "bg-blue-500",
  ON_SITE: "bg-amber-500",
  COMPLETED: "bg-green-500",
  CANCELLED: "bg-red-500",
};

const STATUS_LABEL: Record<CalendarEventStatus, string> = {
  SCHEDULED: "Scheduled",
  EN_ROUTE: "En Route",
  ON_SITE: "On Site",
  COMPLETED: "Done",
  CANCELLED: "Cancelled",
};

function formatTime(isoString: string | null | undefined): string {
  if (!isoString) return "";
  const d = new Date(isoString);
  return d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

export function TodayScheduleCard({ className }: { className?: string }) {
  const now = new Date();
  const today = now.toISOString().slice(0, 10);

  const { data: events, error, loading, refetch } = useAsyncData<Extract<CalendarItem, { kind: "event" }>[]>(
    async (signal) => {
      const params = new URLSearchParams({ from: today, to: today });
      const body = await clientApi<{ items: CalendarItem[] }>(`/api/calendar?${params.toString()}`, { signal });
      return (body?.items ?? []).filter((i): i is Extract<CalendarItem, { kind: "event" }> => i.kind === "event");
    },
    [],
  );
  useRefreshOnFocus(refetch);

  if (!loading && (!events || events.length === 0)) return null;
  if (error) return null;

  return (
    <Card className={cn("p-4", className)}>
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <div className="flex size-9 items-center justify-center rounded-lg bg-violet-50">
            <CalendarDays className="size-5 text-violet-600 dark:text-violet-400" aria-hidden />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Today&apos;s Schedule</h3>
            <p className="text-xs text-slate-500 dark:text-zinc-400">
              {loading ? "Loading..." : events ? `${events.length} event${events.length !== 1 ? "s" : ""}` : ""}
            </p>
          </div>
        </div>
        <Link
          href="/calendar/dispatch"
          className="inline-flex min-h-11 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-300 dark:hover:bg-zinc-800"
        >
          Dispatch board
          <ArrowRight className="size-3" aria-hidden />
        </Link>
      </div>

      {loading ? (
        <div className="mt-3 flex justify-center py-4">
          <Spinner />
        </div>
      ) : events && events.length > 0 ? (
        <div className="mt-3 divide-y divide-slate-100 dark:divide-zinc-800">
          {events.slice(0, 5).map((event) => (
            <div key={event.id} className="flex items-center gap-3 py-2.5">
              <span className={cn("size-2.5 shrink-0 rounded-full", STATUS_DOT[event.status])} aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-slate-900 dark:text-zinc-100">{event.title}</p>
                <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-zinc-400">
                  {event.startTime && (
                    <span className="flex items-center gap-1">
                      <Clock className="size-3" aria-hidden />
                      {formatTime(event.startTime)}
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
              </div>
              <span className="shrink-0 text-xs text-slate-500 dark:text-zinc-400">{STATUS_LABEL[event.status]}</span>
            </div>
          ))}
          {events.length > 5 && (
            <p className="pt-2 text-center text-xs text-slate-500 dark:text-zinc-400">
              +{events.length - 5} more
            </p>
          )}
        </div>
      ) : null}
    </Card>
  );
}
