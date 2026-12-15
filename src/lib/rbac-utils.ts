/**
 * Client-safe RBAC helper.
 *
 * This mirrors the server-side `can()` from src/server/rbac.ts but
 * without the "server-only" import so it can be used in React components
 * (e.g. the sidebar) to filter navigation items by permission.
 *
 * The owner role always returns true.
 */

export type AppRole = "owner" | "admin" | "member";

/** Permission string format: "resource:action" or "resource:*" */
export type Permission = string;

// Permission matrix — mirrors the roles defined in rbac.ts / auth.ts.
// Exported so tests can assert it stays byte-identical to the server matrix
// (a previous drift here left the admin sidebar with no nav items — R-14).
export const MATRIX: Record<AppRole, Permission[]> = {
  owner: [
    "quotation:*", "invoice:*", "client:*", "calendar:*", "settings:*",
    "team:*", "expense:*", "mileage:*", "job:*", "asset:*", "bank:*",
    "receipt:*", "vat:*", "cis:*", "tax:*", "recurringInvoice:*", "floorPlan:*",
    "audit:*", "notification:*", "certificate:*", "timeTracking:*",
    "worker:*",
    "email:configure",
    "email:test",
    "dashboard:visibility", "quotations:visibility", "invoices:visibility",
    "recurringInvoices:visibility", "calendar:visibility", "expenses:visibility",
    "bank:visibility", "mileage:visibility", "timeTracking:visibility",
    "jobs:visibility", "assets:visibility", "certificates:visibility",
    "cis:visibility", "vat:visibility", "selfAssessment:visibility",
    "clients:visibility", "settings:visibility", "help:visibility",
    "workers:visibility",
  ],
  admin: [
    "quotation:*", "invoice:*", "client:*", "calendar:*", "settings:read",
    "team:create", "team:read", "team:update", "team:delete",
    "expense:*", "mileage:*", "job:*", "asset:*", "bank:*",
    "receipt:*", "vat:*", "cis:*", "tax:read",
    "recurringInvoice:*", "floorPlan:*",
    "audit:read", "notification:*", "certificate:*", "timeTracking:*",
    "worker:*",
    "email:configure",
    "email:test",
    "dashboard:visibility", "quotations:visibility", "invoices:visibility",
    "recurringInvoices:visibility", "calendar:visibility", "expenses:visibility",
    "bank:visibility", "mileage:visibility", "timeTracking:visibility",
    "jobs:visibility", "assets:visibility", "certificates:visibility",
    "cis:visibility", "vat:visibility", "selfAssessment:visibility",
    "clients:visibility", "settings:visibility", "help:visibility",
    "workers:visibility",
  ],
  member: [
    "quotation:create", "quotation:read", "quotation:update",
    "invoice:create", "invoice:read",
    "client:create", "client:read",
    "calendar:create", "calendar:read", "calendar:update",
    "team:read",
    "expense:create", "expense:read", "expense:update",
    "mileage:create", "mileage:read", "mileage:update",
    "job:create", "job:read", "job:update",
    "asset:read",
    "bank:read",
    "receipt:create", "receipt:read",
    "vat:read",
    "cis:read",
    "tax:read",
    "recurringInvoice:create", "recurringInvoice:read",
    "floorPlan:create", "floorPlan:read", "floorPlan:update",
    "certificate:create", "certificate:read", "certificate:update",
    "timeTracking:create", "timeTracking:read", "timeTracking:update",
    "worker:create", "worker:read", "worker:update", "worker:pay",
    "workers:visibility",
  ],
};

/**
 * Check if a role (plus custom permissions) has a specific permission.
 * "owner" always returns true.
 */
export function can(role: AppRole, permission: Permission, customPermissions: string[] = []): boolean {
  if (role === "owner") return true;
  const perms = MATRIX[role] ?? [];
  const [resource, action] = permission.split(":") as [string, string];
  const hasRolePerm = perms.some((p) => {
    const [r, a] = p.split(":") as [string, string];
    return r === resource && (a === "*" || a === action);
  });
  if (hasRolePerm) return true;
  return customPermissions.some((p) => {
    const [r, a] = p.split(":") as [string, string];
    return r === resource && (a === "*" || a === action);
  });
}

/**
 * Convert a role string from the DB to an AppRole.
 */
export function toAppRole(role: string | null | undefined): AppRole {
  if (role === "owner" || role === "admin") return role;
  return "member";
}
