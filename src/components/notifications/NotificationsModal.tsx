"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { X } from "lucide-react";
import { cn } from "@/lib/cn";
import { clientApi } from "@/lib/client-api";
import { useAsyncData } from "@/components/ui/useAsyncData";
import { Spinner } from "@/components/ui/display";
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

type Filter = "all" | "unread";

/**
 * Full notification centre opened from the bell ("View all").
 * Portal-rendered (escapes the shell's stacking contexts), focus-trapped,
 * Escape/backdrop close with focus restored to the trigger.
 */
export function NotificationsModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [filter, setFilter] = useState<Filter>("all");
  const panelRef = useRef<HTMLDivElement>(null);
  const previousFocus = useRef<HTMLElement | null>(null);

  const { data, error, loading, refetch, setData } = useAsyncData<NotificationFeed>(
    (signal) =>
      clientApi<NotificationFeed>(notificationsUrl({ limit: 100, unreadOnly: filter === "unread" }), { signal }),
    [open, filter],
    { disabled: !open, errorFallback: "Could not load notifications" },
  );

  // Focus save/restore, Escape, and Tab trap — only while open.
  useEffect(() => {
    if (!open) return;
    previousFocus.current = document.activeElement as HTMLElement;
    panelRef.current?.focus();

    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
        return;
      }
      if (e.key !== "Tab") return;
      const panel = panelRef.current;
      if (!panel) return;
      const focusable = panel.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])',
      );
      if (focusable.length === 0) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault();
        last.focus();
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault();
        first.focus();
      }
    }

    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("keydown", onKey);
      const prev = previousFocus.current;
      if (prev && document.contains(prev)) prev.focus();
    };
  }, [open, onClose]);

  // Optimistic mark-read: update the visible feed instantly, reconcile after.
  const applyRead = useCallback(
    (ids: string[] | "all") => {
      setData((prev) => {
        if (!prev) return prev;
        const now = new Date().toISOString();
        const hit = (n: NotificationItem) =>
          !n.readAt && (ids === "all" || ids.includes(n.id));
        const newlyRead = prev.items.filter(hit).length;
        if (newlyRead === 0) return prev;
        return {
          unreadCount: Math.max(0, prev.unreadCount - newlyRead),
          items: prev.items.map((n) => (hit(n) ? { ...n, readAt: now } : n)),
        };
      });
      const req = ids === "all" ? markAllNotificationsRead() : markNotificationsRead(ids);
      req.then(() => refetch()).catch(() => {
        /* best-effort — refetch on next poll/focus reconciles */
      });
    },
    [setData, refetch],
  );

  const openItem = useCallback(
    (n: NotificationItem) => {
      if (!n.readAt) applyRead([n.id]);
      onClose();
    },
    [applyRead, onClose],
  );

  if (!open) return null;

  const unread = data?.unreadCount ?? 0;

  return createPortal(
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-slate-900/50 p-4 pt-[max(3rem,env(safe-area-inset-top))] dark:bg-black/60 sm:items-center"
      onClick={onClose}
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="notifications-dialog-title"
        tabIndex={-1}
        className="flex max-h-[85vh] supports-[max-height:85dvh]:max-h-[85dvh] w-full max-w-lg flex-col overflow-hidden rounded-xl bg-white shadow-xl outline-none dark:bg-zinc-900"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between gap-3 border-b border-slate-100 px-4 py-3 dark:border-zinc-800 sm:px-5">
          <div className="min-w-0">
            <h2 id="notifications-dialog-title" className="text-base font-semibold text-slate-900 dark:text-zinc-100">
              Notifications
            </h2>
            {data ? (
              <p className="text-xs text-text-muted">
                {unread > 0 ? `${unread} unread` : "You're all caught up"}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex size-11 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-zinc-400 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
            aria-label="Close notifications"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-2 dark:border-zinc-800 sm:px-5">
          <div role="group" aria-label="Filter notifications" className="flex gap-1">
            {(
              [
                ["all", "All"],
                ["unread", unread > 0 ? `Unread (${unread})` : "Unread"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  "min-h-9 rounded-lg px-3 text-xs font-medium transition-colors",
                  filter === key
                    ? "bg-primary-50 text-primary-800 dark:bg-primary-900/40 dark:text-primary-300"
                    : "text-slate-600 hover:bg-slate-100 dark:text-zinc-400 dark:hover:bg-zinc-800",
                )}
              >
                {label}
              </button>
            ))}
          </div>
          {unread > 0 && filter === "all" ? (
            <button
              type="button"
              onClick={() => applyRead("all")}
              className="min-h-9 rounded-lg px-2 text-xs font-medium text-primary-700 hover:text-primary-800 dark:text-primary-400 dark:hover:text-primary-300"
            >
              Mark all read
            </button>
          ) : null}
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
          {loading && !data ? (
            <div className="flex justify-center py-10">
              <Spinner />
            </div>
          ) : error && !data ? (
            <p role="alert" className="m-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-400">
              {error}
            </p>
          ) : !data || data.items.length === 0 ? (
            <div className="px-4 py-10 text-center">
              <p className="text-sm text-slate-500 dark:text-zinc-400">
                {filter === "unread" ? "You're all caught up — no unread notifications." : "No notifications yet"}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100 dark:divide-zinc-800">
              {data.items.map((n) => {
                const href = resourceHref(n);
                const Icon = iconForType(n.type);
                const content = (
                  <div
                    className={cn(
                      "flex w-full items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-zinc-800/50 sm:px-5",
                      !n.readAt && "bg-primary-50/50 dark:bg-primary-900/20",
                    )}
                  >
                    <Icon className="mt-0.5 size-5 shrink-0 text-text-muted" aria-hidden />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-medium text-slate-800 dark:text-zinc-200">{n.title}</p>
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
                        <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary-500" aria-hidden />
                        <span className="sr-only">Unread</span>
                      </>
                    ) : null}
                  </div>
                );
                return (
                  <li key={n.id}>
                    {href ? (
                      <Link href={href} onClick={() => openItem(n)}>
                        {content}
                      </Link>
                    ) : (
                      <button type="button" onClick={() => openItem(n)} className="block w-full">
                        {content}
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}
