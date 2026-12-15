import "server-only";
import { ApiError } from "@/server/errors";
import type { AppRole } from "@/server/auth";
export type { AppRole } from "@/server/auth";

/** Permission string format: "resource:action" or "resource:*" */
export type Permission = string;

// Permission matrix — mirrors the roles defined in auth.ts
// Includes visibility permissions (resource:visibility) that control sidebar display.
// Exported so tests can assert client/lib mirrors stay in sync.
export const MATRIX: Record<AppRole, Permission[]> = {
  owner: [
    "quotation:*", "invoice:*", "client:*", "calendar:*", "settings:*",
    "team:*", "expense:*", "mileage:*", "job:*", "asset:*", "bank:*",
    "receipt:*", "vat:*", "cis:*", "tax:*", "recurringInvoice:*", "floorPlan:*",
    "audit:*", "notification:*", "certificate:*", "timeTracking:*",
    "worker:*",
    "email:configure",
    "email:test",
    // Visibility — owner sees everything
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
    // Visibility — admin sees everything by default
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
 * Throw 403 if the role (and custom permissions) lacks the permission.
 */
export function authorize(role: AppRole, permission: Permission, customPermissions: string[] = []): void {
  if (!can(role, permission, customPermissions)) {
    throw new ApiError(`Forbidden: ${permission}`, 403);
  }
}

/**
 * Extract role from a Better Auth member record's role string.
 */
export function toAppRole(role: string | null | undefined): AppRole {
  if (role === "owner" || role === "admin") return role;
  return "member";
}
