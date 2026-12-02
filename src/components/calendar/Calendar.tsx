"use client";

import { useMemo, useState, useEffect } from "react";
import Link from "next/link";
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Plus,
  Pencil,
  Trash2,
  Sun,
  Download,
} from "lucide-react";
import { cn } from "@/lib/cn";
import { Card, PageHeader, Spinner, EmptyState, QUOTE_STATUS_LABELS } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Input, Textarea, Select } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { authClient } from "@/lib/auth-client";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { useRealtimeSync } from "@/components/ui/useRealtimeSync";
import {
  getMonthGrid,
  WEEKDAY_LABELS,
  toISODate,
  parseISODate,
} from "@/components/calendar/helpers";
import type { QuoteStatus } from "@prisma/client";

type CalendarItem =
  | {
      kind: "event";
        id: string;
        title: string;
        date: string;
        endDate?: string;
        notes?: string;
        location?: string | null;
        assignedToId?: string | null;
        assignedTo?: { id: string; name: string } | null;
    }
  | {
      kind: "job";
      quotationId: string;
      quoteNumber: string;
      title: string;
      status: QuoteStatus;
      clientName?: string;
      startDate?: string;
      completionDate?: string;
    };

// Solid, saturated chip colours — one per quote status plus violet for events.
const STATUS_CHIP: Record<QuoteStatus, string> = {
  DRAFT: "bg-slate-600",
  SENT: "bg-sky-700",
  ACCEPTED: "bg-emerald-700",
  REJECTED: "bg-rose-700",
  EXPIRED: "bg-amber-800",
  ARCHIVED: "bg-slate-600",
};

const EVENT_CHIP = "bg-violet-600";

const STATUS_BORDER: Record<QuoteStatus, string> = {
  DRAFT: "border-l-slate-400",
  SENT: "border-l-sky-500",
  ACCEPTED: "border-l-emerald-500",
  REJECTED: "border-l-rose-500",
  EXPIRED: "border-l-amber-500",
  ARCHIVED: "border-l-slate-300",
};

const EVENT_BORDER = "border-l-violet-500";

const ASSIGNEE_COLORS = [
  "bg-blue-600", "bg-emerald-700", "bg-amber-800", "bg-rose-700",
  "bg-violet-600", "bg-cyan-700", "bg-pink-700", "bg-teal-700",
];

function assigneeColor(id: string): string {
  let hash = 0;
  for (let i = 0; i < id.length; i++) hash = (hash * 31 + id.charCodeAt(i)) | 0;
  return ASSIGNEE_COLORS[Math.abs(hash) % ASSIGNEE_COLORS.length];
}

function initials(name: string): string {
  return name.split(/\s+/).map((w) => w[0]).join("").slice(0, 2).toUpperCase();
}

function chipClass(item: CalendarItem): string {
  return item.kind === "event" ? EVENT_CHIP : STATUS_CHIP[item.status];
}

function borderClass(item: CalendarItem): string {
  return item.kind === "event" ? EVENT_BORDER : STATUS_BORDER[item.status];
}

function itemDay(item: CalendarItem): string {
  return item.kind === "event" ? item.date : item.startDate ?? item.completionDate ?? "";
}

function isWeekend(iso: string): boolean {
  const d = parseISODate(iso);
  if (!d) return false;
  const wd = d.getDay();
  return wd === 0 || wd === 6;
}

export function Calendar() {
  const [view, setView] = useState(() => new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  const [selected, setSelected] = useState(() => toISODate(new Date()));

  const grid = useMemo(() => getMonthGrid(view.getFullYear(), view.getMonth()), [view]);

  const { data: items, error, loading, refetch } = useAsyncData<CalendarItem[]>(
    async (signal) => {
      const first = grid[0].date;
      const last = grid[grid.length - 1].date;
      const data = await clientApi<{ items: CalendarItem[] }>(`/api/calendar?from=${first}&to=${last}`, { signal });
      return data.items ?? [];
    },
    [grid],
    { errorFallback: "Failed to load calendar" },
  );

  useRefreshOnFocus(refetch, { pollMs: 30_000 });
  useRealtimeSync(refetch, ["calendar", "quotations"]);

  const itemsByDay = useMemo(() => {
    const map = new Map<string, CalendarItem[]>();
    for (const item of items ?? []) {
      const day = itemDay(item);
      if (!day) continue;
      const list = map.get(day) ?? [];
      list.push(item);
      map.set(day, list);
    }
    return map;
  }, [items]);

  const selectedItems = useMemo(() => itemsByDay.get(selected) ?? [], [itemsByDay, selected]);

  const monthLabel = useMemo(
    () =>
      new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" }).format(
        new Date(view.getFullYear(), view.getMonth(), 1),
      ),
    [view],
  );

  function changeMonth(delta: number) {
    setView((v) => new Date(v.getFullYear(), v.getMonth() + delta, 1));
  }

  function goToday() {
    const t = new Date();
    setView(new Date(t.getFullYear(), t.getMonth(), 1));
    setSelected(toISODate(t));
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="Business calendar"
        description="Scheduled jobs from your quotations, plus your own events."
        icon={<CalendarDays className="size-5" aria-hidden />}
      />

      <Card className="p-4 sm:p-6">
        {/* Vibrant month banner */}
        <div className="relative mb-5 overflow-hidden rounded-2xl bg-gradient-to-r from-primary-700 via-primary-600 to-violet-600 p-5 text-white shadow-md">
          <div className="pointer-events-none absolute -right-8 -top-12 size-44 rounded-full bg-white/10" aria-hidden />
          <div className="pointer-events-none absolute -bottom-20 right-20 size-44 rounded-full bg-white/10" aria-hidden />
          <div className="relative flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <p className="text-[11px] font-semibold uppercase tracking-widest text-white/80">Scheduled work</p>
              <h2 className="truncate text-2xl font-bold text-white sm:text-3xl">{monthLabel}</h2>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={`/api/calendar/export?from=${grid[0].date}&to=${grid[grid.length - 1].date}`}
                download
                className="inline-flex size-11 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                aria-label="Export calendar as ICS"
                title="Export calendar"
              >
                <Download className="size-5" aria-hidden />
              </a>
              <button
                type="button"
                onClick={() => changeMonth(-1)}
                aria-label="Previous month"
                className="inline-flex size-11 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <ChevronLeft className="size-5" aria-hidden />
              </button>
              <button
                type="button"
                onClick={goToday}
                aria-label="Go to today"
                className="inline-flex h-11 items-center gap-1.5 rounded-xl bg-white dark:bg-zinc-900 px-4 text-sm font-semibold text-primary-700 dark:text-primary-400 shadow-sm transition hover:bg-white/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <Sun className="size-4" aria-hidden />
                Today
              </button>
              <button
                type="button"
                onClick={() => changeMonth(1)}
                aria-label="Next month"
                className="inline-flex size-11 items-center justify-center rounded-xl bg-white/15 text-white transition hover:bg-white/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
              >
                <ChevronRight className="size-5" aria-hidden />
              </button>
            </div>
          </div>
        </div>

        {/* Legend — solid colour pills */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wide text-text-muted">Legend</span>
          <LegendChip className="bg-violet-600" label="Event" />
          <LegendChip className="bg-slate-600" label="Draft" />
          <LegendChip className="bg-sky-700" label="Sent" />
          <LegendChip className="bg-emerald-700" label="Accepted" />
          <LegendChip className="bg-amber-800" label="Expired" />
        </div>

        {loading && !items ? (
          <div className="flex h-72 items-center justify-center">
            <Spinner />
          </div>
        ) : error ? (
          <div className="flex h-72 flex-col items-center justify-center gap-3">
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">{error}</p>
            <Button
              variant="secondary"
              size="md"
              onClick={() => refetch()}
            >
              Try again
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-6 lg:flex-row">
            <div className="min-w-0 flex-1">
              {/* Weekday header + month grid share one scroll container: on very
                  narrow phones the grid keeps 44px-wide day cells and scrolls
                  horizontally instead of squeezing below the touch target.
                  `contain:paint` keeps that scrollable overflow inside this
                  container — without it Chromium still reports a ~2px wider
                  document at 320px (scrollWidth 322) even though the grid is
                  already clipped by overflow-x-auto, failing the responsive
                  audit's horizontal-overflow check. */}
              <div className="overflow-x-auto pb-1 [contain:paint]">
                {/* Weekday header */}
                <div className="grid min-w-[20.75rem] grid-cols-7 sm:min-w-[21.5rem]">
                  {WEEKDAY_LABELS.map((w, i) => (
                    <div
                      key={w}
                      className={cn(
                        "pb-1.5 text-center text-xs font-bold uppercase tracking-wide sm:text-[13px]",
                        i >= 5 ? "text-violet-600 dark:text-violet-400" : "text-text-muted",
                      )}
                    >
                      <span className="hidden sm:inline">{w}</span>
                      <span className="sm:hidden">{w[0]}</span>
                    </div>
                  ))}
                </div>

                {/* Month grid */}
                <div className="grid min-w-[20.75rem] grid-cols-7 border-l border-t border-slate-300 dark:border-zinc-700 sm:min-w-[21.5rem]">
                  {grid.map((day) => {
                    const dayItems = itemsByDay.get(day.date) ?? [];
                    const visible = dayItems.slice(0, 3);
                    const hidden = dayItems.length - visible.length;
                    const isSelected = day.date === selected;
                    const weekend = isWeekend(day.date);
                    return (
                      <button
                        key={day.date}
                        type="button"
                        onClick={() => setSelected(day.date)}
                        aria-pressed={isSelected}
                        className={cn(
                          "flex min-h-11 min-w-11 flex-col gap-1 border-b border-r border-slate-300 dark:border-zinc-700 p-1 text-left transition-all sm:min-h-20 sm:p-1.5",
                          "focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary-600",
                          day.inCurrentMonth
                            ? weekend
                              ? "bg-violet-50/40 dark:bg-violet-500/10"
                              : "bg-white dark:bg-zinc-900"
                            : "bg-slate-50 dark:bg-zinc-900/50",
                          isSelected
                            ? "border-primary-500 bg-primary-50/70 shadow-md ring-2 ring-primary-500/40"
                            : "hover:border-primary-400 hover:shadow-sm",
                        )}
                    >
                      {/* Full date for screen readers only — the accessible name is
                          derived from this + the visible day number/chips, never from a
                          hand-built aria-label (SC 2.5.3 / axe label-content-name-mismatch). */}
                      <span className="sr-only">{day.date}</span>
                      <span
                        className={cn(
                          "text-sm font-bold",
                          day.isToday
                            ? "flex size-6 items-center justify-center rounded-full bg-primary-600 text-white shadow-md ring-2 ring-primary-200 dark:bg-primary-700"
                            : day.inCurrentMonth
                              ? weekend
                                ? "text-violet-700 dark:text-violet-300"
                                : "text-slate-800 dark:text-zinc-200"
                              : "text-text-muted",
                        )}
                      >
                        {day.dayOfMonth}
                      </span>
                      <div className="flex flex-col gap-0.5">
                        {visible.map((item) => (
                          <span
                            key={`${item.kind}-${item.kind === "event" ? item.id : item.quotationId}`}
                            className={cn(
                              "rounded-md px-1 py-0.5 text-[11px] font-semibold leading-3 text-white shadow-sm truncate sm:text-xs",
                              chipClass(item),
                            )}
                          >
                            <span className="hidden sm:inline">{item.title}</span>
                            {/* Visible on mobile only; keep it in the a11y tree so the
                                accessible name still contains the visible text. */}
                            <span className="sm:hidden">
                              {item.kind === "job" ? QUOTE_STATUS_LABELS[item.status][0] : "•"}
                            </span>
                          </span>
                        ))}
                        {hidden > 0 ? (
                          <span className="px-1 text-[11px] font-bold text-primary-700 dark:text-primary-400">+{hidden} more</span>
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
              </div>
            </div>

            {/* Day panel */}
            <DayPanel selected={selected} items={selectedItems} onChanged={refetch} />
          </div>
        )}
      </Card>
    </div>
  );
}

function LegendChip({ className, label }: { className: string; label: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold text-white shadow-sm", className)}>
      {label}
    </span>
  );
}

interface EventFormValues {
  title: string;
  date: string;
  endDate: string;
  location: string;
  notes: string;
  assignedToId: string;
}

type EventItem = Extract<CalendarItem, { kind: "event" }>;

function DayPanel({
  selected,
  items,
  onChanged,
}: {
  selected: string;
  items: CalendarItem[];
  onChanged: () => void;
}) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<EventItem | null>(null);
  const [values, setValues] = useState<EventFormValues | null>(null);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [members, setMembers] = useState<Array<{ id: string; userId: string; user: { name: string } }>>([]);

  // Load members for assignee dropdown when form opens
  useEffect(() => {
    if (!formOpen || members.length > 0) return;
    const run = async () => {
      try {
        const res = await authClient.organization.listMembers();
        if (!res.error) {
          const data = res.data as unknown as { members: Array<{ id: string; userId: string; user: { name: string } }> };
          setMembers(data.members ?? []);
        }
      } catch { /* ignore */ }
    };
    void run();
  }, [formOpen, members.length]);

  // Close/reset the form when the selected day changes. Documented "adjust
  // state when props change" render-phase pattern.
  const [lastSelected, setLastSelected] = useState(selected);
  if (selected !== lastSelected) {
    setLastSelected(selected);
    setFormOpen(false);
    setEditing(null);
    setValues(null);
    setFormError(null);
  }

  function openCreate() {
    setEditing(null);
    setValues({ title: "", date: selected, endDate: "", location: "", notes: "", assignedToId: "" });
    setFormOpen(true);
  }

  function openEdit(item: CalendarItem) {
    if (item.kind !== "event") return;
    setEditing(item);
    setValues({
      title: item.title,
      date: item.date,
      endDate: item.endDate ?? "",
      location: item.location ?? "",
      notes: item.notes ?? "",
      assignedToId: item.assignedToId ?? "",
    });
    setFormOpen(true);
  }

  async function save() {
    if (!values) return;
    setSaving(true);
    setFormError(null);
    try {
      const body = {
        title: values.title.trim(),
        date: values.date,
        endDate: values.endDate || null,
        location: values.location.trim() || null,
        notes: values.notes.trim() || null,
        assignedToId: values.assignedToId || null,
      };
      await clientApi(editing ? `/api/calendar/${editing.id}` : "/api/calendar", {
        method: editing ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      setFormOpen(false);
      setValues(null);
      setEditing(null);
      onChanged();
    } catch (e) {
      setFormError(e instanceof Error ? e.message : "Failed to save event");
    } finally {
      setSaving(false);
    }
  }

  async function remove(item: CalendarItem) {
    if (item.kind !== "event" || deletingId) return;
    setDeletingId(item.id);
    try {
      await clientApi(`/api/calendar/${item.id}`, { method: "DELETE" });
      onChanged();
    } catch (e) {
      setFormError(errorMessage(e, "Failed to delete event"));
    } finally {
      setDeletingId(null);
    }
  }

  const dayLabel = useMemo(() => {
    const d = parseISODate(selected);
    if (!d) return selected;
    return new Intl.DateTimeFormat("en-GB", { weekday: "long", day: "2-digit", month: "long", year: "numeric" }).format(d);
  }, [selected]);

  return (
    <div className="w-full lg:w-80 lg:shrink-0">
      <Card className="overflow-hidden">
        <div className="border-b border-slate-100 dark:border-zinc-800 bg-gradient-to-r from-violet-50 to-primary-50 px-4 py-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="min-w-0 truncate text-sm font-bold text-slate-900 dark:text-zinc-100">{dayLabel}</h3>
            {!formOpen ? (
              <Button
                variant="secondary"
                size="md"
                onClick={openCreate}
                icon={<Plus className="size-4" aria-hidden />}
              >
                Event
              </Button>
            ) : null}
          </div>
        </div>

        <div className="p-4">
          {formOpen ? (
            <div className="space-y-3">
              <div>
                <label htmlFor="ev-title" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  Title
                </label>
                <Input
                  id="ev-title"
                  value={values?.title ?? ""}
                  onChange={(e) => setValues((v) => (v ? { ...v, title: e.target.value } : v))}
                  placeholder="e.g. Site visit"
                />
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
                <div>
                  <label htmlFor="ev-date" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    Date
                  </label>
                  <Input
                    id="ev-date"
                    type="date"
                    value={values?.date ?? selected}
                    onChange={(e) => setValues((v) => (v ? { ...v, date: e.target.value } : v))}
                  />
                </div>
                <div>
                  <label htmlFor="ev-end" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    End date <span className="font-normal text-text-muted">(optional)</span>
                  </label>
                  <Input
                    id="ev-end"
                    type="date"
                    value={values?.endDate ?? ""}
                    onChange={(e) => setValues((v) => (v ? { ...v, endDate: e.target.value } : v))}
                  />
                </div>
              </div>
              <div>
                <label htmlFor="ev-location" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  Location <span className="font-normal text-text-muted">(optional)</span>
                </label>
                <Input
                  id="ev-location"
                  value={values?.location ?? ""}
                  onChange={(e) => setValues((v) => (v ? { ...v, location: e.target.value } : v))}
                  placeholder="e.g. 1 High Street, London"
                />
              </div>
              <div>
                <label htmlFor="ev-notes" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                  Notes <span className="font-normal text-text-muted">(optional)</span>
                </label>
                <Textarea
                  id="ev-notes"
                  rows={2}
                  value={values?.notes ?? ""}
                  onChange={(e) => setValues((v) => (v ? { ...v, notes: e.target.value } : v))}
                />
              </div>
              {members.length > 0 ? (
                <div>
                  <label htmlFor="ev-assignee" className="mb-1 block text-xs font-semibold text-slate-700 dark:text-zinc-300">
                    Assign to <span className="font-normal text-text-muted">(optional)</span>
                  </label>
                  <Select
                    id="ev-assignee"
                    value={values?.assignedToId ?? ""}
                    onChange={(e) => setValues((v) => (v ? { ...v, assignedToId: e.target.value } : v))}
                  >
                    <option value="">Unassigned</option>
                    {members.map((m) => (
                      <option key={m.id} value={m.userId}>{m.user.name}</option>
                    ))}
                  </Select>
                </div>
              ) : null}
              {formError ? <p className="text-sm text-red-600 dark:text-red-400">{formError}</p> : null}
              <div className="flex gap-2">
                <Button onClick={save} loading={saving} loadingLabel="Saving…">
                  {editing ? "Save changes" : "Add event"}
                </Button>
                <Button
                  variant="ghost"
                  onClick={() => {
                    setFormOpen(false);
                    setValues(null);
                    setEditing(null);
                    setFormError(null);
                  }}
                >
                  Cancel
                </Button>
              </div>
            </div>
          ) : items.length === 0 ? (
            <div className="py-4">
              <EmptyState
                icon={<CalendarDays className="size-5" aria-hidden />}
                title="No events"
                description="Click “Event” to add something, or schedule a job on a quotation."
              />
            </div>
          ) : (
            <ul className="space-y-2">
              {items.map((item, idx) => (
                <li
                  key={`${item.kind}-${item.kind === "event" ? item.id : item.quotationId}-${idx}`}
                  className={cn(
                    "rounded-xl border border-slate-200 dark:border-zinc-800 border-l-4 bg-white dark:bg-zinc-900 p-3 shadow-sm",
                    borderClass(item),
                  )}
                >
                  <div className="flex items-start gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-900 dark:text-zinc-100">{item.title}</p>
                        {item.kind === "event" ? (
                          <span className="rounded-full bg-violet-600 px-2 py-0.5 text-[10px] font-bold text-white">
                            Event
                          </span>
                        ) : (
                          <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-bold text-white", STATUS_CHIP[item.status])}>
                            {QUOTE_STATUS_LABELS[item.status]}
                          </span>
                        )}
                      </div>
                      {item.kind === "job" ? (
                        <div className="mt-0.5 space-y-0.5 text-xs text-text-muted">
                          <p className="truncate font-medium text-slate-600 dark:text-zinc-400">
                            {item.quoteNumber}
                            {item.clientName ? ` · ${item.clientName}` : ""}
                          </p>
                          {item.startDate || item.completionDate ? (
                            <p className="truncate">
                              {item.startDate ? `Starts ${formatDay(item.startDate)}` : ""}
                              {item.startDate && item.completionDate ? " · " : ""}
                              {item.completionDate ? `Completes ${formatDay(item.completionDate)}` : ""}
                            </p>
                          ) : null}
                        </div>
                      ) : item.notes ? (
                        <p className="mt-0.5 line-clamp-2 text-xs text-text-muted">{item.notes}</p>
                      ) : null}
                      {item.kind === "event" && item.assignedTo ? (
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <span className={cn("inline-flex size-5 items-center justify-center rounded-full text-[9px] font-bold text-white", assigneeColor(item.assignedTo.id))}>
                            {initials(item.assignedTo.name)}
                          </span>
                          <span className="text-xs text-slate-500 dark:text-zinc-400">{item.assignedTo.name}</span>
                        </div>
                      ) : null}
                    </div>
                  </div>
                  <div className="mt-2 flex items-center justify-end gap-1 border-t border-slate-100 dark:border-zinc-800 pt-2">
                    {item.kind === "job" ? (
                      <Link
                        href={`/quotations/${item.quotationId}`}
                        className="inline-flex h-11 items-center rounded-lg px-3 text-xs font-semibold text-primary-700 dark:text-primary-400 hover:bg-primary-50"
                      >
                        Open quote →
                      </Link>
                    ) : (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(item)}
                          aria-label="Edit event"
                          className="inline-flex size-11 items-center justify-center rounded-lg text-text-muted hover:bg-slate-100 dark:hover:bg-zinc-800 hover:text-slate-900 dark:hover:text-zinc-100"
                        >
                          <Pencil className="size-4" aria-hidden />
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(item)}
                          aria-label="Delete event"
                          className="inline-flex size-11 items-center justify-center rounded-lg text-text-muted hover:bg-red-50 hover:text-red-600"
                        >
                          {deletingId === item.id ? <Spinner className="size-4" /> : <Trash2 className="size-4" aria-hidden />}
                        </button>
                      </>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </div>
  );
}

function formatDay(iso: string): string {
  const d = parseISODate(iso);
  if (!d) return iso;
  return new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short" }).format(d);
}