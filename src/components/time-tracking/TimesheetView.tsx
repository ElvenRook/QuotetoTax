"use client";

import { useState, useMemo } from "react";
import { Calendar, Download, Clock, Briefcase, Car, Coffee } from "lucide-react";
import { Card, EmptyState } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";

interface TimeEntry {
  id: string;
  userId: string;
  type: string;
  startedAt: string;
  endedAt: string | null;
  durationMinutes: number | null;
  calendarEventId: string | null;
  jobId: string | null;
  source: string;
  notes: string | null;
  startLatitude: number | null;
  startLongitude: number | null;
  endLatitude: number | null;
  endLongitude: number | null;
}

interface SummaryRow {
  date: string;
  totalMinutes: number;
  labourMinutes: number;
  travelMinutes: number;
  breakMinutes: number;
  entryCount: number;
}

function formatMinutes(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${h}h ${m}m`;
}

function formatTime(iso: string): string {
  return new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short" });
}

function getWeekRange(date: Date): { from: string; to: string } {
  const d = new Date(date);
  const day = d.getDay();
  const diff = d.getDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(d);
  monday.setDate(diff);
  const sunday = new Date(monday);
  sunday.setDate(monday.getDate() + 6);
  return {
    from: monday.toISOString().split("T")[0],
    to: sunday.toISOString().split("T")[0],
  };
}

const TYPE_ICONS: Record<string, typeof Clock> = {
  LABOUR: Briefcase,
  TRAVEL: Car,
  BREAK: Coffee,
};

const TYPE_LABELS: Record<string, string> = {
  LABOUR: "Labour",
  TRAVEL: "Travel",
  BREAK: "Break",
};

export function TimesheetView() {
  const [view, setView] = useState<"daily" | "weekly">("daily");
  const [currentDate, setCurrentDate] = useState(new Date());

  const dateRange = useMemo(() => {
    if (view === "weekly") {
      return getWeekRange(currentDate);
    }
    const d = currentDate.toISOString().split("T")[0];
    return { from: d, to: d };
  }, [view, currentDate]);

  const { data, error: dataError, refetch } = useAsyncData<{ entries: TimeEntry[]; summary: SummaryRow[] }>(
    async (signal) => {
      const [entriesRes, summaryRes] = await Promise.all([
        clientApi<{ entries: TimeEntry[] }>(
          `/api/time-entries?from=${dateRange.from}&to=${dateRange.to}T23:59:59Z`,
          { signal },
        ),
        clientApi<{ summary: SummaryRow[] }>(
          `/api/time-entries/summary?from=${dateRange.from}&to=${dateRange.to}T23:59:59Z&groupBy=${view === "weekly" ? "week" : "day"}`,
          { signal },
        ),
      ]);
      return { entries: entriesRes.entries, summary: summaryRes.summary };
    },
    [dateRange.from, dateRange.to, view],
  );
  useRefreshOnFocus(refetch);

  const entries = data?.entries ?? [];
  const summary = data?.summary ?? [];

  const totalMinutes = summary.reduce((sum, s) => sum + s.totalMinutes, 0);
  const labourMinutes = summary.reduce((sum, s) => sum + s.labourMinutes, 0);
  const travelMinutes = summary.reduce((sum, s) => sum + s.travelMinutes, 0);
  const breakMinutes = summary.reduce((sum, s) => sum + s.breakMinutes, 0);

  const prev = () => {
    const d = new Date(currentDate);
    if (view === "weekly") {
      d.setDate(d.getDate() - 7);
    } else {
      d.setDate(d.getDate() - 1);
    }
    setCurrentDate(d);
  };

  const next = () => {
    const d = new Date(currentDate);
    if (view === "weekly") {
      d.setDate(d.getDate() + 7);
    } else {
      d.setDate(d.getDate() + 1);
    }
    setCurrentDate(d);
  };

  const exportCsv = async () => {
    try {
      const res = await fetch(
        `/api/time-entries/export?from=${dateRange.from}&to=${dateRange.to}T23:59:59Z`,
      );
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `timesheet-${dateRange.from}-to-${dateRange.to}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      alert(errorMessage(e, "Failed to export"));
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-center gap-2">
          <Calendar className="size-5 text-primary-600" />
          <h2 className="text-lg font-semibold">Timesheet</h2>
        </div>
        <div className="flex items-center gap-2">
          <Select
            value={view}
            onChange={(e) => setView(e.target.value as "daily" | "weekly")}
            className="w-32"
          >
            <option value="daily">Daily</option>
            <option value="weekly">Weekly</option>
          </Select>
          <Button variant="secondary" size="sm" onClick={prev}>&larr;</Button>
          <span className="text-sm font-medium min-w-[140px] text-center">
            {view === "weekly"
              ? `W/C ${formatDate(dateRange.from + "T00:00:00Z")}`
              : formatDate(currentDate.toISOString())}
          </span>
          <Button variant="secondary" size="sm" onClick={next}>&rarr;</Button>
          <Button variant="secondary" size="sm" onClick={exportCsv} icon={<Download className="size-4" />}>
            Export
          </Button>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <Card className="p-3">
          <p className="text-xs text-slate-500 dark:text-zinc-400">Total</p>
          <p className="text-lg font-bold">{formatMinutes(totalMinutes)}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-slate-500 dark:text-zinc-400 flex items-center gap-1"><Briefcase className="size-3" /> Labour</p>
          <p className="text-lg font-bold text-blue-600">{formatMinutes(labourMinutes)}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-slate-500 dark:text-zinc-400 flex items-center gap-1"><Car className="size-3" /> Travel</p>
          <p className="text-lg font-bold text-amber-700 dark:text-amber-400">{formatMinutes(travelMinutes)}</p>
        </Card>
        <Card className="p-3">
          <p className="text-xs text-slate-500 dark:text-zinc-400 flex items-center gap-1"><Coffee className="size-3" /> Break</p>
          <p className="text-lg font-bold text-slate-600">{formatMinutes(breakMinutes)}</p>
        </Card>
      </div>

      {/* Entry List */}
      <Card className="divide-y divide-slate-200 dark:divide-zinc-700">
        {entries.length === 0 ? (
          <EmptyState title="No time entries" description="No time entries for this period" />
        ) : (
          entries.map((entry) => {
            const Icon = TYPE_ICONS[entry.type] ?? Clock;
            return (
              <div key={entry.id} className="flex items-center gap-3 p-3">
                <div className="size-8 rounded-full bg-slate-100 dark:bg-zinc-800 flex items-center justify-center">
                  <Icon className="size-4 text-slate-500 dark:text-zinc-400" />
                </div>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium truncate">
                    {TYPE_LABELS[entry.type] ?? entry.type}
                    {entry.calendarEventId && <span className="text-slate-500 dark:text-zinc-400 ml-2">#{entry.calendarEventId.slice(0, 8)}</span>}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">
                    {formatTime(entry.startedAt)}
                    {entry.endedAt ? ` → ${formatTime(entry.endedAt)}` : " → now"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="text-sm font-mono font-medium">
                    {entry.durationMinutes != null ? formatMinutes(entry.durationMinutes) : "—"}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-zinc-400">{entry.source}</p>
                </div>
                {entry.startLatitude != null && (
                  <div className="size-2 rounded-full bg-green-500" title="GPS captured" />
                )}
              </div>
            );
          })
        )}
      </Card>

      {dataError && (
        <p className="text-sm text-red-600 dark:text-red-400">{dataError}</p>
      )}
    </div>
  );
}
