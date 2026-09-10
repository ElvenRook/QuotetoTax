import "server-only";
import { authorize, type Permission } from "@/server/rbac";
import type { OrgContext } from "@/server/org";

/**
 * Authorize an action against the full OrgContext.
 *
 * This ensures customPermissions (from TeamMember → TeamMemberPermission)
 * are always checked alongside the role-based permission matrix.
 *
 * Use this instead of raw `authorize(role, permission)` in API route handlers.
 */
export function authorizeOrg(org: OrgContext, permission: Permission): void {
  authorize(org.role, permission, org.customPermissions);
}
