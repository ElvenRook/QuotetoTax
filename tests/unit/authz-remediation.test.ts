/**
 * §6 authorisation remediation regression guards (R-01, R-07, R-09, R-14).
 *
 * Pure static checks — no DB, no HTTP:
 *   1. Guard coverage: every API route using requireOrg() must also call
 *      authorizeOrg() (or be on the documented allowlist with its own gate).
 *   2. Permission-literal drift: every authorizeOrg("...") string must be
 *      held by a non-owner role in the matrix, or be on the documented
 *      owner-only-in-effect list (R-09 normalization deferred to product).
 *   3. Client/server MATRIX deep-equal — the rbac-utils drift that left the
 *      admin sidebar with zero nav items (R-14).
 *   4. GRANTABLE_PERMISSIONS never includes owner-only powers (R-01).
 */

import { describe, it, expect, vi } from "vitest";
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";

vi.mock("server-only", () => ({}));
vi.mock("@/server/errors", () => ({
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));
vi.mock("@/server/auth", () => ({ type: {} }));

const { MATRIX: serverMatrix, can } = await import("@/server/rbac");
const { MATRIX: clientMatrix } = await import("@/lib/rbac-utils");
const { GRANTABLE_PERMISSIONS, PERMISSION_GROUPS, VISIBILITY_GROUP } =
  await import("@/lib/rbac-grantable");
const { RBAC_PRESETS } = await import("@/lib/rbac-presets");

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const API_ROOT = join(process.cwd(), "src", "app", "api");

function listRouteFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listRouteFiles(p));
    else if (entry.name === "route.ts") out.push(p);
  }
  return out;
}

function relPath(abs: string): string {
  return relative(API_ROOT, abs).split(sep).join("/");
}

/**
 * Routes that use requireOrg() without authorizeOrg() by design — each has
 * its own equivalent gate. Adding a file here requires stating that gate.
 * (`api/events` is absent: it never calls requireOrg — custom session auth.)
 */
const GUARD_ALLOWLIST = new Set([
  // Manual businessId ownership check on the job row (line 34-37).
  "import/status/[jobId]/route.ts",
  // Self-scoped: all queries filtered by session.user.id only.
  "notifications/route.ts",
  "notifications/preferences/route.ts",
  // OAuth return leg; requireOrg already gates it, syncAccountStatus is a
  // read-only status refresh on the caller's own business.
  "stripe/onboarding/return/route.ts",
]);

/**
 * Permission strings used via authorizeOrg that no non-owner role holds —
 * they are owner-only in effect today. Documented rather than silently
 * normalized: full matrix normalization is a product decision (R-09), but
 * any NEW string landing here needs the same explicit decision.
 */
const OWNER_ONLY_EFFECT = new Set([
  "business:create",
  "business:read",
  "business:update",
  "settings:manage",
  "settings:update",
  "invoices:create",
  "invoices:delete",
  "invoices:read",
  "invoices:send",
  "invoices:update",
  "quotations:send",
  "tax:create",
  "tax:update",
  "time-entries:create",
  "time-entries:delete",
  "time-entries:read",
  "time-entries:update",
]);

// ---------------------------------------------------------------------------
// 1. Guard coverage (R-07)
// ---------------------------------------------------------------------------

describe("route guard coverage (R-07)", () => {
  const files = listRouteFiles(API_ROOT);

  it("finds the API route tree", () => {
    expect(files.length).toBeGreaterThan(200);
  });

  it("every requireOrg() route also calls authorizeOrg() or is allowlisted", () => {
    const offenders: string[] = [];
    for (const f of files) {
      const content = readFileSync(f, "utf8");
      // Real call only — api/events mentions requireOrg() in a doc comment.
      if (!content.includes("await requireOrg(")) continue;
      if (content.includes("authorizeOrg(")) continue;
      const rel = relPath(f);
      if (GUARD_ALLOWLIST.has(rel)) continue;
      offenders.push(rel);
    }
    expect(offenders, `routes with requireOrg but no authorizeOrg: ${offenders.join(", ")}`).toEqual([]);
  });

  it("allowlist entries still exist and still lack authorizeOrg", () => {
    for (const rel of GUARD_ALLOWLIST) {
      const f = join(API_ROOT, rel);
      const content = readFileSync(f, "utf8");
      expect(content.includes("await requireOrg("), `${rel} should use requireOrg`).toBe(true);
      expect(content.includes("authorizeOrg("), `${rel} is allowlisted — remove entry if it gained authorizeOrg`).toBe(false);
    }
  });
});

// ---------------------------------------------------------------------------
// 2. Permission-literal drift (R-09)
// ---------------------------------------------------------------------------

describe("authorizeOrg permission literals vs matrix (R-09)", () => {
  it("every literal is held by a non-owner role or is documented owner-only", () => {
    const offenders: string[] = [];
    const seen = new Set<string>();
    for (const f of listRouteFiles(API_ROOT)) {
      const content = readFileSync(f, "utf8");
      for (const m of content.matchAll(/authorizeOrg\([^,]+,\s*"([^"]+)"\)/g)) {
        const perm = m[1];
        if (seen.has(perm)) continue;
        seen.add(perm);
        const held = can("admin", perm) || can("member", perm);
        if (!held && !OWNER_ONLY_EFFECT.has(perm)) {
          offenders.push(perm);
        }
      }
    }
    expect(
      offenders,
      `undocumented permission strings (add to matrix or OWNER_ONLY_EFFECT): ${offenders.join(", ")}`,
    ).toEqual([]);
    expect(seen.size).toBeGreaterThan(50);
  });

  it("email:test is granted to admin (test-email must not sit on invoice:update)", async () => {
    const { authorize } = await import("@/server/rbac");
    expect(can("admin", "email:test")).toBe(true);
    expect(() => authorize("member", "email:test")).toThrow("Forbidden");
  });
});

// ---------------------------------------------------------------------------
// 3. Client/server matrix sync (R-14)
// ---------------------------------------------------------------------------

describe("client MATRIX mirrors server MATRIX (R-14)", () => {
  it("rbac-utils MATRIX is deep-equal to rbac.ts MATRIX", () => {
    expect(clientMatrix).toEqual(serverMatrix);
  });

  it("admin holds dashboard:visibility (admin sidebar nav regression)", () => {
    expect(can("admin", "dashboard:visibility")).toBe(true);
    expect(clientMatrix.admin).toContain("dashboard:visibility");
  });
});

// ---------------------------------------------------------------------------
// 4. Grantable permission allowlist (R-01)
// ---------------------------------------------------------------------------

describe("GRANTABLE_PERMISSIONS allowlist (R-01)", () => {
  it("excludes owner-only powers", () => {
    for (const forbidden of [
      "settings:update",
      "settings:manage",
      "business:create",
      "business:read",
      "business:update",
      "time-entries:create",
      "time-entries:update",
      "time-entries:delete",
      "invoices:send",
      "quotations:send",
      "gdpr:erasure",
    ]) {
      expect(GRANTABLE_PERMISSIONS.has(forbidden), `${forbidden} must not be grantable`).toBe(false);
    }
  });

  it("includes every UI checkbox and preset permission", () => {
    for (const group of [...PERMISSION_GROUPS, VISIBILITY_GROUP]) {
      for (const p of group.permissions) {
        expect(GRANTABLE_PERMISSIONS.has(p), `UI group permission missing from allowlist: ${p}`).toBe(true);
      }
    }
    for (const preset of RBAC_PRESETS) {
      for (const p of preset.permissions) {
        expect(GRANTABLE_PERMISSIONS.has(p), `preset permission missing from allowlist: ${p}`).toBe(true);
      }
    }
  });
});
