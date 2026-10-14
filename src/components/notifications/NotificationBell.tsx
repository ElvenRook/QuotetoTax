"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { cn } from "@/lib/cn";
import { clientApi } from "@/lib/client-api";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { useRealtimeSync } from "@/components/ui/useRealtimeSync";

interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string | null;
  resourceType: string | null;
  resourceId: string | null;
  readAt: string | null;
  createdAt: string;
  actor: { id: string; name: string } | null;
}

function timeAgo(iso: string): string {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

function resourceHref(item: NotificationItem): string | null {
  if (item.resourceType === "quotation" && item.resourceId) return `/quotations/${item.resourceId}`;
  if (item.resourceType === "invoice" && item.resourceId) return `/invoices/${item.resourceId}`;
  if (item.resourceType === "calendar" && item.resourceId) return `/calendar`;
  return null;
}

export function NotificationBell() {
  const [open, setOpen] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const { data, refetch } = useAsyncData<{ items: NotificationItem[]; unreadCount: number }>(
    (signal) => clientApi<{ items: NotificationItem[]; unreadCount: number }>("/api/notifications?limit=20", { signal }),
    [],
  );
  useRefreshOnFocus(refetch, { pollMs: 30_000 });
  useRealtimeSync(refetch);

  const unread = data?.unreadCount ?? 0;

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (panelRef.current && !panelRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  async function markAll() {
    try {
      await clientApi("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ all: true }),
      });
      refetch();
    } catch { /* best-effort */ }
  }

  return (
    <div className="relative" ref={panelRef}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ""}`}
        className="relative flex size-11 items-center justify-center rounded-lg text-slate-500 dark:text-zinc-400 hover:bg-slate-100 dark:hover:bg-zinc-800"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white ring-2 ring-white dark:ring-zinc-900">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div className="absolute right-0 top-full z-50 mt-2 w-80 max-h-96 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-zinc-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Notifications</h3>
            {unread > 0 ? (
              <button type="button" onClick={markAll} className="text-xs font-medium text-primary-700 hover:text-primary-800 dark:hover:text-primary-400 dark:text-primary-400">
                Mark all read
              </button>
            ) : null}
          </div>
          <div className="overflow-y-auto max-h-80">
            {!data ? (
              <div className="flex justify-center py-8 text-sm text-slate-500 dark:text-zinc-400">Loading…</div>
            ) : data.items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm text-slate-500 dark:text-zinc-400">No notifications yet</p>
              </div>
            ) : (
              data.items.map((n) => {
                const href = resourceHref(n);
                const content = (
                  <div className={cn("px-4 py-3 border-b border-slate-50 dark:border-zinc-800 last:border-0", !n.readAt && "bg-primary-50/50 dark:bg-primary-900/20")}>
                    <div className="flex items-start gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="text-sm text-slate-800 dark:text-zinc-200">
                          <span className="font-medium">{n.title}</span>
                        </p>
                        {n.body ? <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400 line-clamp-2">{n.body}</p> : null}
                        <p className="mt-1 text-[11px] text-text-muted">
                          {n.actor ? <>{n.actor.name} · </> : null}
                          {timeAgo(n.createdAt)}
                        </p>
                      </div>
                      {!n.readAt ? (
                        <span className="mt-1 size-2 shrink-0 rounded-full bg-primary-500" aria-label="Unread" />
                      ) : null}
                    </div>
                  </div>
                );
                return href ? (
                  <Link key={n.id} href={href} onClick={() => setOpen(false)} className="block hover:bg-slate-50 dark:hover:bg-zinc-800/50">
                    {content}
                  </Link>
                ) : (
                  <div key={n.id}>{content}</div>
                );
              })
            )}
          </div>
        </div>
      ) : null}
    </div>
  );
}
