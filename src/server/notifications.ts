import "server-only";

import { db } from "@/server/db";
import { log } from "@/lib/log";

/** Notification types emitted by the app. */
export const NOTIFICATION_TYPES = {
  QUOTATION_ASSIGNED: "quotation.assigned",
  QUOTATION_STATUS_CHANGED: "quotation.status_changed",
  INVOICE_ASSIGNED: "invoice.assigned",
  INVOICE_SENT: "invoice.sent",
  INVOICE_OVERDUE: "invoice.overdue",
  CALENDAR_EVENT_ASSIGNED: "calendar.assigned",
  CALENDAR_EVENT_STATUS_CHANGED: "calendar.status_changed",
  TEAM_INVITE: "team.invite",
  TEAM_JOINED: "team.joined",
} as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];

export interface CreateNotificationInput {
  userId: string;
  organizationId: string;
  businessId?: string | null;
  actorId?: string | null;
  type: NotificationType;
  title: string;
  body?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
}

/** Best-effort: notification failures never break the caller. */
export async function createNotification(input: CreateNotificationInput): Promise<void> {
  try {
    await db.notification.create({
      data: {
        userId: input.userId,
        organizationId: input.organizationId,
        businessId: input.businessId ?? null,
        actorId: input.actorId ?? null,
        type: input.type,
        title: input.title,
        body: input.body ?? null,
        resourceType: input.resourceType ?? null,
        resourceId: input.resourceId ?? null,
      },
    });
  } catch (e) {
    log("warn", "notification.create_failed", { type: input.type, error: e instanceof Error ? e.message : String(e) });
  }
}

/** Create the same notification for multiple users (fire-and-forget per user). */
export async function notifyUsers(inputs: CreateNotificationInput[]): Promise<void> {
  await Promise.allSettled(inputs.map((i) => createNotification(i)));
}

/** Get unread count for a user. */
export async function getUnreadCount(userId: string): Promise<number> {
  try {
    return await db.notification.count({ where: { userId, readAt: null } });
  } catch {
    return 0;
  }
}

/** List notifications for a user, newest first. */
export async function listNotifications(
  userId: string,
  opts: { limit?: number; unreadOnly?: boolean } = {},
): Promise<
  Array<{
    id: string;
    type: string;
    title: string;
    body: string | null;
    resourceType: string | null;
    resourceId: string | null;
    readAt: Date | null;
    createdAt: Date;
    actor: { id: string; name: string } | null;
  }>
> {
  const limit = Math.min(opts.limit ?? 50, 100);
  try {
    return await db.notification.findMany({
      where: { userId, ...(opts.unreadOnly ? { readAt: null } : {}) },
      orderBy: { createdAt: "desc" },
      take: limit,
      select: {
        id: true,
        type: true,
        title: true,
        body: true,
        resourceType: true,
        resourceId: true,
        readAt: true,
        createdAt: true,
        actor: { select: { id: true, name: true } },
      },
    });
  } catch {
    return [];
  }
}

/** Mark a single notification as read. */
export async function markRead(userId: string, notificationId: string): Promise<void> {
  try {
    await db.notification.updateMany({
      where: { id: notificationId, userId, readAt: null },
      data: { readAt: new Date() },
    });
  } catch {
    // best-effort
  }
}

/** Mark all notifications for a user as read. */
export async function markAllRead(userId: string): Promise<void> {
  try {
    await db.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
  } catch {
    // best-effort
  }
}
