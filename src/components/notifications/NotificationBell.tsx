"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Bell } from "lucide-react";
import { cn } from "@/lib/cn";
import { clientApi } from "@/lib/client-api";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { useRefreshOnFocus } from "@/components/ui/useRefreshOnFocus";
import { useRealtimeSync } from "@/components/ui/useRealtimeSync";
import { useDropdownKeys } from "@/components/ui/use-dropdown-keys";
import {
  iconForType,
  markAllNotificationsRead,
  markNotificationsRead,
  notificationsUrl,
  resourceHref,
  timeAgo,
  type NotificationFeed,
  type NotificationItem,
} from "@/components/notifications/notification-shared";
import { NotificationsModal } from "@/components/notifications/NotificationsModal";

/**
 * Bell + recent-notifications popover (sidebar opens upward, topbar downward).
 * Keyboard: Escape/arrows/Home/End via `useDropdownKeys`. Rows mark themselves
 * read on activation (optimistic PATCH) before navigating; "View all" opens
 * the full notification centre modal.
 */
export function NotificationBell({ variant }: { variant: "sidebar" | "topbar" }) {
  const [open, setOpen] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const { onContainerKeyDown } = useDropdownKeys({ open, setOpen, containerRef, triggerRef });

  const { data, refetch, setData } = useAsyncData<NotificationFeed>(
    (signal) => clientApi<NotificationFeed>(notificationsUrl({ limit: 20 }), { signal }),
    [],
  );
  useRefreshOnFocus(refetch, { pollMs: 30_000 });
  useRealtimeSync(refetch);

  const unread = data?.unreadCount ?? 0;

  // Close on outside click
  useEffect(() => {
    if (!open) return;
    function handleClick(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", handleClick);
    return () => document.removeEventListener("mousedown", handleClick);
  }, [open]);

  /** Optimistic mark-read, then reconcile with the server. */
  const applyRead = useCallback(
    (ids: string[] | "all") => {
      setData((prev) => {
        if (!prev) return prev;
        const now = new Date().toISOString();
        const hit = (n: NotificationItem) => !n.readAt && (ids === "all" || ids.includes(n.id));
        const newlyRead = prev.items.filter(hit).length;
        if (newlyRead === 0) return prev;
        return {
          unreadCount: Math.max(0, prev.unreadCount - newlyRead),
          items: prev.items.map((n) => (hit(n) ? { ...n, readAt: now } : n)),
        };
      });
      const req = ids === "all" ? markAllNotificationsRead() : markNotificationsRead(ids);
      req.then(() => refetch()).catch(() => {
        /* best-effort — poll/focus refetch reconciles */
      });
    },
    [setData, refetch],
  );

  const openItem = useCallback(
    (n: NotificationItem) => {
      if (!n.readAt) applyRead([n.id]);
      setOpen(false);
    },
    [applyRead],
  );

  const openModal = useCallback(() => {
    setOpen(false);
    triggerRef.current?.focus();
    setModalOpen(true);
  }, []);

  const closeNotificationsModal = useCallback(() => {
    setModalOpen(false);
  }, []);

  return (
    <div className="relative" ref={containerRef} onKeyDown={onContainerKeyDown}>
      <button
        type="button"
        ref={triggerRef}
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ""}`}
        className="relative flex size-11 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800"
      >
        <Bell className="size-5" aria-hidden />
        {unread > 0 ? (
          <span className="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-red-500 text-[10px] font-bold text-white ring-2 ring-white dark:ring-zinc-900">
            {unread > 99 ? "99+" : unread}
          </span>
        ) : null}
      </button>

      {open ? (
        <div
          role="menu"
          aria-label="Notifications"
          className={cn(
            "z-50 flex max-h-96 flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-zinc-800 dark:bg-zinc-900",
            variant === "sidebar"
              ? "absolute bottom-full left-0 mb-2 w-72"
              : "absolute right-0 top-full mt-2 w-80 max-w-[calc(100vw-2rem)]",
          )}
        >
          <div className="shrink-0 border-b border-slate-100 px-4 py-3 dark:border-zinc-800">
            <h3 className="text-sm font-semibold text-slate-900 dark:text-zinc-100">Notifications</h3>
            {data ? (
              <p className="text-xs text-text-muted">
                {unread > 0 ? `${unread} unread` : "You're all caught up"}
              </p>
            ) : null}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            {!data ? (
              <div className="flex justify-center py-8 text-sm text-slate-500 dark:text-zinc-400">Loading…</div>
            ) : data.items.length === 0 ? (
              <div className="px-4 py-8 text-center">
                <p className="text-sm text-slate-500 dark:text-zinc-400">No notifications yet</p>
              </div>
            ) : (
              data.items.map((n) => {
                const href = resourceHref(n);
                const Icon = iconForType(n.type);
                const content = (
                  <div
                    className={cn(
                      "flex items-start gap-2 px-4 py-3 transition-colors hover:bg-slate-50 dark:hover:bg-zinc-800/50",
                      !n.readAt && "bg-primary-50/50 dark:bg-primary-900/20",
                    )}
                  >
                    <Icon className="mt-0.5 size-4 shrink-0 text-text-muted" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm text-slate-800 dark:text-zinc-200">
                        <span className="font-medium">{n.title}</span>
                      </p>
                      {n.body ? (
                        <p className="mt-0.5 text-xs text-slate-500 dark:text-zinc-400 line-clamp-2">{n.body}</p>
                      ) : null}
                      <p className="mt-1 text-[11px] text-text-muted">
                        {n.actor ? <>{n.actor.name} · </> : null}
                        {timeAgo(n.createdAt)}
                      </p>
                    </div>
                    {!n.readAt ? (
                      <>
                        <span className="mt-1 size-2 shrink-0 rounded-full bg-primary-500" aria-hidden />
                        <span className="sr-only">Unread</span>
                      </>
                    ) : null}
                  </div>
                );
                return href ? (
                  <Link
                    key={n.id}
                    role="menuitem"
                    href={href}
                    onClick={() => openItem(n)}
                    className="block border-b border-slate-50 last:border-0 dark:border-zinc-800"
                  >
                    {content}
                  </Link>
                ) : (
                  <button
                    key={n.id}
                    type="button"
                    role="menuitem"
                    onClick={() => openItem(n)}
                    className="block w-full border-b border-slate-50 text-left last:border-0 dark:border-zinc-800"
                  >
                    {content}
                  </button>
                );
              })
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-slate-100 p-1 dark:border-zinc-800">
            {unread > 0 ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => applyRead("all")}
                className="min-h-11 rounded-lg px-3 text-xs font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300"
              >
                Mark all read
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              role="menuitem"
              onClick={openModal}
              className="min-h-11 rounded-lg px-3 text-xs font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            >
              View all
            </button>
          </div>
        </div>
      ) : null}

      <NotificationsModal open={modalOpen} onClose={closeNotificationsModal} />
    </div>
  );
}
