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
  VARIATION_APPROVED: "variation.approved",
  VARIATION_DECLINED: "variation.declined",
} as const;

export type NotificationType = (typeof NOTIFICATION_TYPES)[keyof typeof NOTIFICATION_TYPES];

/** User-friendly labels for each notification type. */
export const NOTIFICATION_TYPE_LABELS: Record<NotificationType, string> = {
  "quotation.assigned": "Quotation assigned to you",
  "quotation.status_changed": "Quotation status changed",
  "invoice.assigned": "Invoice assigned to you",
  "invoice.sent": "Invoice sent",
  "invoice.overdue": "Invoice overdue",
  "calendar.assigned": "Calendar event assigned to you",
  "calendar.status_changed": "Calendar event status changed",
  "team.invite": "Team invitation",
  "team.joined": "Team member joined",
  "variation.approved": "Variation approved",
  "variation.declined": "Variation declined",
};

export interface NotificationPreferences {
  /** Disabled notification types. Missing key = enabled (opt-out model). */
  disabled?: string[];
}

/** Parse the JSON preferences stored on the User row. */
export function parsePreferences(raw: string): NotificationPreferences {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (parsed && typeof parsed === "object" && Array.isArray((parsed as NotificationPreferences).disabled)) {
      return { disabled: (parsed as NotificationPreferences).disabled };
    }
    return {};
  } catch {
    return {};
  }
}

/** Check if a notification type is enabled for a user. */
export function isNotificationEnabled(prefs: NotificationPreferences, type: NotificationType): boolean {
  return !prefs.disabled?.includes(type);
}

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
    // Check user preferences — skip if this type is disabled for the user.
    const user = await db.user.findUnique({
      where: { id: input.userId },
      select: { notificationPreferences: true },
    });
    if (user) {
      const prefs = parsePreferences(user.notificationPreferences);
      if (!isNotificationEnabled(prefs, input.type)) return;
    }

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

// ----------------------------------------------------------------------------
// Convenience: notify an assigned user (lookup business → create notification)
// ----------------------------------------------------------------------------

export interface NotifyAssignedInput {
  businessId: string;
  userId: string;
  actorId: string | null;
  type: NotificationType;
  title: string;
  body?: string | null;
  resourceType?: string | null;
  resourceId?: string | null;
}

/**
 * Best-effort notification to an assigned user. Looks up the business to get
 * the organizationId, then fires createNotification. Never throws.
 */
export async function notifyAssignedUser(input: NotifyAssignedInput): Promise<void> {
  try {
    const biz = await db.business.findUnique({
      where: { id: input.businessId },
      select: { organizationId: true },
    });
    if (!biz?.organizationId) return;
    // Tenant guard (M-02): never write into a user's feed unless they are a
    // member of the notifying business's organization.
    const member = await db.member.findFirst({
      where: { userId: input.userId, organizationId: biz.organizationId },
    });
    if (!member) return;
    await createNotification({
      userId: input.userId,
      organizationId: biz.organizationId,
      businessId: input.businessId,
      actorId: input.actorId,
      type: input.type,
      title: input.title,
      body: input.body ?? null,
      resourceType: input.resourceType ?? null,
      resourceId: input.resourceId ?? null,
    });
  } catch {
    // best-effort — notification failures must never break the caller
  }
}
