import {
  AlertTriangle,
  Bell,
  CalendarDays,
  CheckCircle2,
  FileText,
  ReceiptText,
  Users,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import { clientApi } from "@/lib/client-api";

/** Shape returned by GET /api/notifications. */
export interface NotificationItem {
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

export interface NotificationFeed {
  items: NotificationItem[];
  unreadCount: number;
}

/** Relative timestamp for feed rows ("just now" / "5m ago" / "3h ago" / "2d ago"). */
export function timeAgo(iso: string): string {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

/** In-app route a notification links to, or null when it is feed-only. */
export function resourceHref(item: NotificationItem): string | null {
  if (item.resourceType === "quotation" && item.resourceId) return `/quotations/${item.resourceId}`;
  if (item.resourceType === "invoice" && item.resourceId) return `/invoices/${item.resourceId}`;
  if (item.resourceType === "calendar" && item.resourceId) return `/calendar`;
  return null;
}

const TYPE_ICONS: Record<string, LucideIcon> = {
  "invoice.overdue": AlertTriangle,
  "variation.approved": CheckCircle2,
  "variation.declined": XCircle,
};

const PREFIX_ICONS: Record<string, LucideIcon> = {
  quotation: FileText,
  invoice: ReceiptText,
  calendar: CalendarDays,
  team: Users,
};

/** Icon for a notification type — exact-type overrides first, then prefix. */
export function iconForType(type: string): LucideIcon {
  return TYPE_ICONS[type] ?? PREFIX_ICONS[type.split(".")[0] ?? ""] ?? Bell;
}

/** GET /api/notifications URL with the given options. */
export function notificationsUrl(opts: { limit?: number; unreadOnly?: boolean } = {}): string {
  const params = new URLSearchParams();
  params.set("limit", String(opts.limit ?? 20));
  if (opts.unreadOnly) params.set("unread", "1");
  return `/api/notifications?${params.toString()}`;
}

/** PATCH /api/notifications — mark the given ids read (best-effort callers). */
export function markNotificationsRead(ids: string[]): Promise<unknown> {
  return clientApi("/api/notifications", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
}

/** PATCH /api/notifications — mark every unread notification read. */
export function markAllNotificationsRead(): Promise<unknown> {
  return clientApi("/api/notifications", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ all: true }),
  });
}
