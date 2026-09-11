import "server-only";
import { ApiError } from "@/server/errors";
import type { AppRole } from "@/server/auth";
export type { AppRole } from "@/server/auth";

/** Permission string format: "resource:action" or "resource:*" */
export type Permission = string;

// Permission matrix — mirrors the roles defined in auth.ts
const MATRIX: Record<AppRole, Permission[]> = {
  owner: [
    "quotation:*", "invoice:*", "client:*", "calendar:*", "settings:*",
    "team:*", "expense:*", "mileage:*", "job:*", "asset:*", "bank:*",
    "receipt:*", "vat:*", "cis:*", "tax:*", "recurringInvoice:*", "floorPlan:*",
    "audit:*", "notification:*", "certificate:*",
  ],
  admin: [
    "quotation:*", "invoice:*", "client:*", "calendar:*", "settings:read",
    "team:create", "team:read", "team:update", "team:delete",
    "expense:*", "mileage:*", "job:*", "asset:*", "bank:*",
    "receipt:*", "vat:*", "cis:*", "tax:read",
    "recurringInvoice:*", "floorPlan:*",
    "audit:read", "notification:*", "certificate:*",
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
