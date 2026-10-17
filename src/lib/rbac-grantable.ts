/**
 * Grantable permission vocabulary — single source of truth for what the
 * custom-permission editor may PUT to `TeamMemberPermission` (audit R-01).
 *
 * The server validates against GRANTABLE_PERMISSIONS; the team-settings UI
 * renders checkboxes from PERMISSION_GROUPS / VISIBILITY_GROUP and applies
 * presets from rbac-presets — both feed the same set, so UI and server can
 * never disagree about what is grantable.
 */

import { RBAC_PRESETS } from "@/lib/rbac-presets";

export interface PermissionGroup {
  label: string;
  permissions: string[];
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    label: "Quotations",
    permissions: ["quotation:create", "quotation:read", "quotation:update", "quotation:delete"],
  },
  {
    label: "Invoices",
    permissions: ["invoice:create", "invoice:read", "invoice:update", "invoice:delete"],
  },
  {
    label: "Recurring Invoices",
    permissions: ["recurringInvoice:create", "recurringInvoice:read", "recurringInvoice:update", "recurringInvoice:delete"],
  },
  {
    label: "Clients",
    permissions: ["client:create", "client:read", "client:update", "client:delete"],
  },
  {
    label: "Calendar",
    permissions: ["calendar:create", "calendar:read", "calendar:update", "calendar:delete"],
  },
  {
    label: "Jobs",
    permissions: ["job:create", "job:read", "job:update", "job:delete"],
  },
  {
    label: "Expenses & Receipts",
    permissions: ["expense:create", "expense:read", "expense:update", "expense:delete", "receipt:create", "receipt:read"],
  },
  {
    label: "Mileage",
    permissions: ["mileage:create", "mileage:read", "mileage:update", "mileage:delete"],
  },
  {
    label: "Time Tracking",
    permissions: ["timeTracking:create", "timeTracking:read", "timeTracking:update", "timeTracking:delete"],
  },
  {
    label: "Assets",
    permissions: ["asset:read", "asset:create", "asset:update", "asset:delete"],
  },
  {
    label: "Bank",
    permissions: ["bank:read", "bank:create", "bank:update", "bank:delete"],
  },
  {
    label: "VAT",
    permissions: ["vat:read", "vat:create", "vat:update", "vat:delete"],
  },
  {
    label: "CIS",
    permissions: ["cis:read", "cis:create", "cis:update", "cis:delete"],
  },
  {
    label: "Workers",
    permissions: ["worker:create", "worker:read", "worker:update", "worker:delete", "worker:pay"],
  },
  {
    label: "Tax & Self Assessment",
    permissions: ["tax:read", "tax:create", "tax:update", "tax:delete"],
  },
  {
    label: "Floor Plans",
    permissions: ["floorPlan:create", "floorPlan:read", "floorPlan:update", "floorPlan:delete"],
  },
  {
    label: "Certificates",
    permissions: ["certificate:create", "certificate:read", "certificate:update", "certificate:delete"],
  },
  {
    label: "Team",
    permissions: ["team:create", "team:read", "team:update", "team:delete"],
  },
  {
    label: "Audit & Notifications",
    permissions: ["audit:read", "notification:*"],
  },
];

export const VISIBILITY_GROUP: PermissionGroup = {
  label: "Section visibility (controls sidebar display)",
  permissions: [
    "dashboard:visibility", "quotations:visibility", "invoices:visibility",
    "recurringInvoices:visibility", "calendar:visibility", "expenses:visibility",
    "bank:visibility", "mileage:visibility", "timeTracking:visibility",
    "jobs:visibility", "assets:visibility", "certificates:visibility",
    "cis:visibility", "vat:visibility", "selfAssessment:visibility",
    "clients:visibility", "settings:visibility", "help:visibility",
    "workers:visibility",
  ],
};

/** Every permission string the grant endpoint will accept (R-01 allowlist). */
export const GRANTABLE_PERMISSIONS: ReadonlySet<string> = new Set([
  ...PERMISSION_GROUPS.flatMap((g) => g.permissions),
  ...VISIBILITY_GROUP.permissions,
  ...RBAC_PRESETS.flatMap((p) => p.permissions),
]);
