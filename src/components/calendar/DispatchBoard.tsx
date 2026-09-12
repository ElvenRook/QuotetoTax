"use client";

import { useState } from "react";
import Link from "next/link";
import {
  DndContext,
  DragOverlay,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { CalendarDays, Plus, RefreshCw } from "lucide-react";
import { EmptyState, Spinner } from "@/components/ui/display";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/inputs";
import { clientApi, errorMessage } from "@/lib/client-api";
import { authClient } from "@/lib/auth-client";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { DispatchColumn } from "./DispatchColumn";
import { DispatchCard } from "./DispatchCard";
import type { CalendarItem } from "@/server/calendar";
import type { CalendarEventStatus } from "@prisma/client";

const DISPATCH_STATUSES: CalendarEventStatus[] = ["SCHEDULED", "EN_ROUTE", "ON_SITE", "COMPLETED", "CANCELLED"];

interface TeamMember {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

interface TeamInfo {
  id: string;
  name: string;
  memberCount: number;
  createdAt: string;
}

export function DispatchBoard() {
  const { data: events, error, setData, refetch } = useAsyncData<Extract<CalendarItem, { kind: "event" }>[]>(
    async (signal) => {
      const now = new Date();
      const from = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 7).toISOString().slice(0, 10);
      const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 30).toISOString().slice(0, 10);
      const params = new URLSearchParams({ from, to });
      const body = await clientApi<{ items: CalendarItem[] }>(`/api/calendar?${params.toString()}`, { signal });
      return (body?.items ?? []).filter((i): i is Extract<CalendarItem, { kind: "event" }> => i.kind === "event");
    },
    [],
    { errorFallback: "Failed to load schedule" },
  );

  const { data: teamContext } = useAsyncData<{ teams: TeamInfo[]; activeTeamId: string | null }>(
    async (signal) => {
      return clientApi<{ teams: TeamInfo[]; activeTeamId: string | null }>("/api/team/teams", { signal });
    },
    [],
    { errorFallback: "Failed to load teams" },
  );

  const activeTeamId = teamContext?.activeTeamId ?? null;

  const { data: teamMembers } = useAsyncData<TeamMember[]>(
    async (signal) => {
      if (!activeTeamId) return [];
      const body = await clientApi<{ members: TeamMember[] }>(`/api/team/${activeTeamId}/members`, { signal });
      return body?.members ?? [];
    },
    [activeTeamId],
    { errorFallback: "Failed to load team members" },
  );

  const [active, setActive] = useState<Extract<CalendarItem, { kind: "event" }> | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [filterAssignee, setFilterAssignee] = useState<string>("");
  const { data: session } = authClient.useSession();

  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 5 } }),
    useSensor(KeyboardSensor),
  );

  useRefreshOnFocus(refetch);

  async function moveEvent(eventId: string, to: CalendarEventStatus) {
    const event = events?.find((e) => e.id === eventId);
    if (!event || event.status === to) return;
    const from = event.status;
    setActionError(null);

    // Optimistic update
    setData((d) => d ? d.map((e) => (e.id === eventId ? { ...e, status: to } : e)) : d);

    try {
      await clientApi(`/api/calendar/${eventId}/status`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status: to }),
      });
    } catch (e) {
      const msg = errorMessage(e, "Could not update status");
      setData((d) => d ? d.map((e) => (e.id === eventId ? { ...e, status: from } : e)) : d);
      setActionError(msg);
    }
  }

  function onDragStart(event: DragStartEvent) {
    setActive(events?.find((e) => e.id === event.active.id) ?? null);
  }

  function onDragEnd(event: DragEndEvent) {
    setActive(null);
    const { active: a, over } = event;
    if (!over) return;
    const to = String(over.id);
    if (!(DISPATCH_STATUSES as readonly string[]).includes(to)) return;
    void moveEvent(String(a.id), to as CalendarEventStatus);
  }

  const items = events ?? [];
  const filtered = filterAssignee === "__mine"
    ? items.filter((e) => e.assignedToId === session?.user?.id)
    : filterAssignee
      ? items.filter((e) => e.assignedToId === filterAssignee)
      : items;
  const byStatus = (status: CalendarEventStatus) => filtered.filter((e) => e.status === status);

  return (
    <div className="animate-fade-in">
      {actionError ? (
        <p role="alert" className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {actionError}
        </p>
      ) : null}

      {error && !events ? (
        <div className="mt-4 rounded-lg bg-red-50 px-4 py-8 text-center">
          <p role="alert" className="text-sm text-red-700">{error}</p>
          <Button variant="secondary" size="md" className="mt-3" onClick={() => refetch()}>
            Try again
          </Button>
        </div>
      ) : error ? (
        <p role="alert" className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>
      ) : null}

      <div className="mb-3 flex flex-wrap items-center gap-3">
        <div className="flex items-center gap-2">
          <label htmlFor="filter-assignee" className="text-sm font-medium text-slate-700 dark:text-zinc-300">
            Engineer:
          </label>
          <Select
            id="filter-assignee"
            value={filterAssignee}
            onChange={(e) => setFilterAssignee(e.target.value)}
            className="h-11 min-h-[44px] w-auto text-sm"
          >
            <option value="">All engineers</option>
            <option value="__mine">My schedule</option>
            {teamMembers?.map((m) => (
              <option key={m.id} value={m.id}>{m.name}</option>
            ))}
          </Select>
        </div>
        <Button variant="ghost" size="sm" onClick={() => refetch()} icon={<RefreshCw className="size-4" />}>
          Refresh
        </Button>
      </div>

      {!events ? (
        <div className="flex justify-center py-16">
          <Spinner />
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          icon={<CalendarDays className="size-8" />}
          title="No events scheduled"
          description="Create your first calendar event or accept a quotation to see jobs here."
          action={
            <Link href="/calendar" className="inline-flex h-11 items-center gap-2 rounded-lg bg-primary-700 px-4 text-sm font-medium text-white hover:bg-primary-800">
              <Plus className="size-4" aria-hidden /> New event
            </Link>
          }
        />
      ) : (
        <DndContext sensors={sensors} onDragStart={onDragStart} onDragEnd={onDragEnd}>
          <div className="grid grid-cols-1 gap-3 overflow-x-auto pb-2 sm:grid-cols-2 lg:grid-cols-5">
            {DISPATCH_STATUSES.map((status) => (
              <DispatchColumn
                key={status}
                status={status}
                events={byStatus(status)}
                onStatusChange={moveEvent}
                onRefresh={refetch}
              />
            ))}
          </div>
          <DragOverlay>
            {active ? (
              <DispatchCard event={active} overlay />
            ) : null}
          </DragOverlay>
        </DndContext>
      )}
    </div>
  );
}
