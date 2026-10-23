/**
 * Notification type taxonomy + user-facing labels.
 * Single source of truth shared by the server DAO (`src/server/notifications.ts`)
 * and client UI (bell, modal, preferences) — client components must not import
 * from `@/server/*` (ESLint server/client boundary rule), so the definitions
 * live here in `src/lib/`.
 */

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
