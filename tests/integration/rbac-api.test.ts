/* eslint-disable @typescript-eslint/no-explicit-any -- test code uses dynamic JSON from route handlers */
// RBAC + multi-tenancy API integration suite.
//
// Verifies that:
//   1. The authorize() permission matrix is correct for every role.
//   2. requireOrg() resolves (or rejects) based on session + DB state.
//   3. API route handlers enforce both RBAC and tenant boundaries.
//
// Runs against its own throwaway Postgres schema on DATABASE_URL (overridden
// BEFORE any app module is imported). Auth is mocked so we control sessions
// per-test.

import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPgTestDb } from "../helpers/test-db";

// ---------------------------------------------------------------------------
// 1. Environment — must be set before ANY app import
// ---------------------------------------------------------------------------

const testDb = createPgTestDb("rbac_api");
process.env.WEBHOOK_SECRET = "rbac-api-test-webhook-secret";

// ---------------------------------------------------------------------------
// 2. Mocks — vi.mock is hoisted above imports
// ---------------------------------------------------------------------------

// server-only throws at import time in Node — neutralise it so server modules
// can be dynamically imported in vitest. (It only protects against client
// bundling; in a Node test runner it's just a throw.)
// Using vi.mock (hoisted) so it applies before any dynamic imports.
vi.mock("server-only", () => ({}));

// Mock next/headers so we control what requireOrg() sees.
vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Headers()),
}));

// Hoisted reference that the mock factory below can close over.
const { mockSession } = vi.hoisted(() => ({
  mockSession: { value: undefined as unknown },
}));

// Mock @/server/auth so requireOrg() uses our controlled session.
vi.mock("@/server/auth", () => ({
  auth: {
    api: {
      getSession: vi.fn().mockImplementation(() => mockSession.value),
    },
  },
}));

// The settings → email routes resolve SMTP/IMAP host names (SSRF guard). Keep
// the suite hermetic: pretend every host resolves to a public address.
vi.mock("@/server/network-guard", () => ({
  resolveMailHost: vi.fn(async (host: string) => ({ host, address: "203.0.113.10", family: 4 })),
  isPrivateAddress: vi.fn(() => false),
  allowPrivateMailHosts: vi.fn(() => false),
}));

// ---------------------------------------------------------------------------
// 3. Dynamic imports — AFTER env overrides + mocks
// ---------------------------------------------------------------------------

type AppDb = PrismaClient;

let db: AppDb;
let authorizeMod: typeof import("@/server/rbac");
let requireOrgMod: typeof import("@/server/org");
let quotationsRoute: typeof import("@/app/api/quotations/route");
let quotationIdRoute: typeof import("@/app/api/quotations/[id]/route");
let clientsRoute: typeof import("@/app/api/clients/route");
let clientIdRoute: typeof import("@/app/api/clients/[id]/route");
let permissionsRoute: typeof import("@/app/api/team-members/[id]/permissions/route");
let teamMembersRoute: typeof import("@/app/api/team/[teamId]/members/route");
let erasureRoute: typeof import("@/app/api/privacy/erasure/route");
let exportRoute: typeof import("@/app/api/privacy/export/route");
let auditRoute: typeof import("@/app/api/audit/route");
let sessionMod: typeof import("@/server/session");
let eventsRoute: typeof import("@/app/api/events/route");
let emailSettingsRoute: typeof import("@/app/api/settings/email/route");

// Seed fixtures
interface RbacFixtures {
  // Org A
  ownerA: string;
  adminA: string;
  memberA: string;
  orgA: string;
  businessA: string;
  clientA: string;
  quoteA: string;
  invoiceA: string;
  teamA: string;

  // Org B (tenant isolation)
  ownerB: string;
  orgB: string;
  businessB: string;
  clientB: string;
  quoteB: string;
  invoiceB: string;
  teamB: string;
}

let fixtures: RbacFixtures;

// ---------------------------------------------------------------------------
// 4. Helpers
// ---------------------------------------------------------------------------

/** Build a minimal NextRequest for testing route handlers. */
function makeReq(
  method: string,
  url: string,
  body?: unknown,
  extraHeaders?: Record<string, string>,
): any {
  const headers: Record<string, string> = {
    "x-forwarded-for": "127.0.0.1",
    ...extraHeaders,
  };
  const init: RequestInit = { method, headers };
  if (body !== undefined && method !== "GET") {
    init.body = JSON.stringify(body);
    headers["content-type"] = "application/json";
  }
  return new Request(url, init);
}

/** Set the mock session for requireOrg(). Call in beforeEach/it blocks. */
function setMockSession(session: unknown) {
  mockSession.value = session;
}

/** Build a session object matching what requireOrg() reads. */
function buildSession(userId: string, orgId: string) {
  return {
    // MFA is mandatory: a real session reaching a route has already proven a
    // second factor, and the owner is TOTP-enrolled.
    user: { id: userId, name: "Test User", email: "test@test.test", twoFactorEnabled: true },
    session: { activeOrganizationId: orgId, mfaVerified: true },
  };
}

// ---------------------------------------------------------------------------
// 5. Setup / teardown
// ---------------------------------------------------------------------------

beforeAll(async () => {
  testDb.setup();

  [
    db,
    authorizeMod,
    requireOrgMod,
    quotationsRoute,
    quotationIdRoute,
    clientsRoute,
    clientIdRoute,
    permissionsRoute,
    teamMembersRoute,
    erasureRoute,
    exportRoute,
    auditRoute,
    sessionMod,
    eventsRoute,
    emailSettingsRoute,
  ] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/server/rbac"),
    import("@/server/org"),
    import("@/app/api/quotations/route"),
    import("@/app/api/quotations/[id]/route"),
    import("@/app/api/clients/route"),
    import("@/app/api/clients/[id]/route"),
    import("@/app/api/team-members/[id]/permissions/route"),
    import("@/app/api/team/[teamId]/members/route"),
    import("@/app/api/privacy/erasure/route"),
    import("@/app/api/privacy/export/route"),
    import("@/app/api/audit/route"),
    import("@/server/session"),
    import("@/app/api/events/route"),
    import("@/app/api/settings/email/route"),
  ]);

  // ---- Seed two tenants with multiple role members -----------------------

  // --- Org A ---------------------------------------------------------------
  const ownerA = await db.user.create({
    data: { name: "Owner A", email: "rbac-owner-a@test.test", emailVerified: true },
  });
  const adminA = await db.user.create({
    data: { name: "Admin A", email: "rbac-admin-a@test.test", emailVerified: true },
  });
  const memberA = await db.user.create({
    data: { name: "Member A", email: "rbac-member-a@test.test", emailVerified: true },
  });

  const orgA = await db.organization.create({
    data: { id: "org-rbac-a", name: "Org A", slug: "org-rbac-a" },
  });

  const businessA = await db.business.create({
    data: {
      ownerId: ownerA.id,
      organizationId: orgA.id,
      name: "Acme RBAC",
      slug: "acme-rbac-a",
    },
  });

  await db.businessSettings.create({ data: { businessId: businessA.id } });

  // Members: owner, admin, member
  await db.member.create({
    data: { organizationId: orgA.id, userId: ownerA.id, role: "owner" },
  });
  await db.member.create({
    data: { organizationId: orgA.id, userId: adminA.id, role: "admin" },
  });
  await db.member.create({
    data: { organizationId: orgA.id, userId: memberA.id, role: "member" },
  });

  // Client + quotation + invoice for org A
  const clientA = await db.client.create({
    data: {
      businessId: businessA.id,
      organizationId: orgA.id,
      name: "Client A1",
      email: "client-a1@rbac.test",
    },
  });

  const quoteA = await db.quotation.create({
    data: {
      businessId: businessA.id,
      organizationId: null,
      clientId: clientA.id,
      quoteNumber: "QT-RBAC-A-1",
      title: "Quote A1",
      createdById: ownerA.id,
    },
  });

  await db.quotationLineItem.create({
    data: { quotationId: quoteA.id, category: "LABOUR", description: "Labour A", quantity: 1 },
  });

  const invoiceA = await db.invoice.create({
    data: {
      businessId: businessA.id,
      organizationId: orgA.id,
      clientId: clientA.id,
      invoiceNumber: "INV-RBAC-A-1",
      title: "Invoice A1",
      createdById: ownerA.id,
    },
  });

  // --- Org B (isolation tenant) --------------------------------------------
  const ownerB = await db.user.create({
    data: { name: "Owner B", email: "rbac-owner-b@test.test", emailVerified: true },
  });

  const orgB = await db.organization.create({
    data: { id: "org-rbac-b", name: "Org B", slug: "org-rbac-b" },
  });

  const businessB = await db.business.create({
    data: {
      ownerId: ownerB.id,
      organizationId: orgB.id,
      name: "Beta RBAC",
      slug: "beta-rbac-b",
    },
  });

  await db.businessSettings.create({ data: { businessId: businessB.id } });

  await db.member.create({
    data: { organizationId: orgB.id, userId: ownerB.id, role: "owner" },
  });

  const clientB = await db.client.create({
    data: {
      businessId: businessB.id,
      organizationId: orgB.id,
      name: "Client B1",
      email: "client-b1@rbac.test",
    },
  });

  const quoteB = await db.quotation.create({
    data: {
      businessId: businessB.id,
      organizationId: null,
      clientId: clientB.id,
      quoteNumber: "QT-RBAC-B-1",
      title: "Quote B1",
      createdById: ownerB.id,
    },
  });

  await db.quotationLineItem.create({
    data: { quotationId: quoteB.id, category: "MATERIAL", description: "Material B", quantity: 2 },
  });

  const invoiceB = await db.invoice.create({
    data: {
      businessId: businessB.id,
      organizationId: orgB.id,
      clientId: clientB.id,
      invoiceNumber: "INV-RBAC-B-1",
      title: "Invoice B1",
      createdById: ownerB.id,
    },
  });

  // --- Teams (R-01 / R-05 fixtures) ----------------------------------------
  const teamA = await db.team.create({
    data: { organizationId: orgA.id, name: "Team A" },
  });
  const teamB = await db.team.create({
    data: { organizationId: orgB.id, name: "Team B" },
  });
  await db.teamMember.create({
    data: { teamId: teamA.id, userId: memberA.id, role: "member" },
  });

  // --- Audit rows (R-03 scoping fixtures) ----------------------------------
  // null-businessId rows are shared unless filtered by userId (the fix).
  await db.auditEvent.create({
    data: { action: "auth.signin_success", userId: ownerA.id, ip: "10.0.0.1" },
  });
  await db.auditEvent.create({
    data: { action: "auth.signin_success", userId: ownerB.id, ip: "10.0.0.2" },
  });

  fixtures = {
    ownerA: ownerA.id,
    adminA: adminA.id,
    memberA: memberA.id,
    orgA: orgA.id,
    businessA: businessA.id,
    clientA: clientA.id,
    quoteA: quoteA.id,
    invoiceA: invoiceA.id,
    teamA: teamA.id,
    ownerB: ownerB.id,
    orgB: orgB.id,
    businessB: businessB.id,
    clientB: clientB.id,
    quoteB: quoteB.id,
    invoiceB: invoiceB.id,
    teamB: teamB.id,
  };
});

afterAll(async () => {
  await db?.$disconnect();
  testDb.teardown();
});

beforeEach(() => {
  mockSession.value = undefined;
});

// =========================================================================
// PART 1 — authorize() permission matrix (pure, no DB)
// =========================================================================

describe("authorize() — permission matrix", () => {
  // ---- owner --------------------------------------------------------------
  describe("owner role", () => {
    const role = "owner" as const;

    it("has all wildcard permissions", () => {
      expect(() => authorizeMod.authorize(role, "quotation:*")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "invoice:*")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "client:*")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "settings:*")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "team:*")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "expense:*")).not.toThrow();
    });

    it("can delete any resource", () => {
      expect(() => authorizeMod.authorize(role, "quotation:delete")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "invoice:delete")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "client:delete")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "settings:delete")).not.toThrow();
    });
  });

  // ---- admin --------------------------------------------------------------
  describe("admin role", () => {
    const role = "admin" as const;

    it("can read/update/delete quotations", () => {
      expect(() => authorizeMod.authorize(role, "quotation:read")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "quotation:update")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "quotation:delete")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "quotation:create")).not.toThrow();
    });

    it("can read/update/delete clients", () => {
      expect(() => authorizeMod.authorize(role, "client:read")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "client:update")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "client:delete")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "client:create")).not.toThrow();
    });

    it("can read settings but not update or delete", () => {
      expect(() => authorizeMod.authorize(role, "settings:read")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "settings:update")).toThrow("Forbidden");
      expect(() => authorizeMod.authorize(role, "settings:delete")).toThrow("Forbidden");
    });

    it("can manage team members", () => {
      expect(() => authorizeMod.authorize(role, "team:create")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "team:read")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "team:update")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "team:delete")).not.toThrow();
    });

    it("can read tax but not update", () => {
      expect(() => authorizeMod.authorize(role, "tax:read")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "tax:update")).toThrow("Forbidden");
    });

    it("can configure the business email account (owner/admin only)", () => {
      expect(() => authorizeMod.authorize(role, "email:configure")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "email:test")).not.toThrow();
    });
  });

  // ---- member -------------------------------------------------------------
  describe("member role", () => {
    const role = "member" as const;

    it("can create/read/update quotations", () => {
      expect(() => authorizeMod.authorize(role, "quotation:create")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "quotation:read")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "quotation:update")).not.toThrow();
    });

    it("CANNOT delete quotations", () => {
      expect(() => authorizeMod.authorize(role, "quotation:delete")).toThrow("Forbidden");
    });

    it("can create/read invoices but not update or delete", () => {
      expect(() => authorizeMod.authorize(role, "invoice:create")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "invoice:read")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "invoice:update")).toThrow("Forbidden");
      expect(() => authorizeMod.authorize(role, "invoice:delete")).toThrow("Forbidden");
    });

    it("can create/read clients but not update or delete", () => {
      expect(() => authorizeMod.authorize(role, "client:create")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "client:read")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "client:update")).toThrow("Forbidden");
      expect(() => authorizeMod.authorize(role, "client:delete")).toThrow("Forbidden");
    });

    it("CANNOT touch settings at all", () => {
      expect(() => authorizeMod.authorize(role, "settings:read")).toThrow("Forbidden");
      expect(() => authorizeMod.authorize(role, "settings:create")).toThrow("Forbidden");
      expect(() => authorizeMod.authorize(role, "settings:update")).toThrow("Forbidden");
      expect(() => authorizeMod.authorize(role, "settings:delete")).toThrow("Forbidden");
    });

    it("CANNOT configure or test the business email account", () => {
      expect(() => authorizeMod.authorize(role, "email:configure")).toThrow("Forbidden");
      expect(() => authorizeMod.authorize(role, "email:test")).toThrow("Forbidden");
    });

    it("can create/read/update calendar events", () => {
      expect(() => authorizeMod.authorize(role, "calendar:create")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "calendar:read")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "calendar:update")).not.toThrow();
    });

    it("CANNOT delete calendar events", () => {
      expect(() => authorizeMod.authorize(role, "calendar:delete")).toThrow("Forbidden");
    });

    it("can read team but not manage", () => {
      expect(() => authorizeMod.authorize(role, "team:read")).not.toThrow();
      expect(() => authorizeMod.authorize(role, "team:create")).toThrow("Forbidden");
      expect(() => authorizeMod.authorize(role, "team:update")).toThrow("Forbidden");
      expect(() => authorizeMod.authorize(role, "team:delete")).toThrow("Forbidden");
    });
  });

  // ---- toAppRole ----------------------------------------------------------
  describe("toAppRole()", () => {
    it("preserves owner and admin", () => {
      expect(authorizeMod.toAppRole("owner")).toBe("owner");
      expect(authorizeMod.toAppRole("admin")).toBe("admin");
    });

    it("defaults anything else to member", () => {
      expect(authorizeMod.toAppRole("member")).toBe("member");
      expect(authorizeMod.toAppRole("superadmin")).toBe("member");
      expect(authorizeMod.toAppRole(null)).toBe("member");
      expect(authorizeMod.toAppRole(undefined)).toBe("member");
      expect(authorizeMod.toAppRole("")).toBe("member");
    });
  });
});

// =========================================================================
// PART 2 — requireOrg() session resolution
// =========================================================================

describe("requireOrg() — session resolution", () => {
  it("throws 401 when no session", async () => {
    setMockSession(undefined);
    await expect(requireOrgMod.requireOrg()).rejects.toMatchObject({ status: 401 });
  });

  it("throws 401 when session has no user", async () => {
    setMockSession({ user: null, session: { activeOrganizationId: "org-rbac-a" } });
    await expect(requireOrgMod.requireOrg()).rejects.toMatchObject({ status: 401 });
  });

  it("auto-resolves org when no activeOrganizationId but user owns a business", async () => {
    setMockSession({
      user: { id: fixtures.ownerA, name: "Owner A", email: "o@a.test" },
      session: { activeOrganizationId: null, mfaVerified: true },
    });
    const ctx = await requireOrgMod.requireOrg();
    expect(ctx.orgId).toBe(fixtures.orgA);
    expect(ctx.businessId).toBe(fixtures.businessA);
    expect(ctx.role).toBe("owner");
  });

  it("throws 400 when no activeOrganizationId and user has no business", async () => {
    setMockSession({
      user: { id: fixtures.memberA, name: "Member A", email: "m@a.test" },
      session: { activeOrganizationId: null, mfaVerified: true },
    });
    await expect(requireOrgMod.requireOrg()).rejects.toMatchObject({ status: 400 });
  });

  it("throws 403 when user is not a member of the org", async () => {
    // ownerB is not a member of orgA
    setMockSession(buildSession(fixtures.ownerB, fixtures.orgA));
    await expect(requireOrgMod.requireOrg()).rejects.toMatchObject({ status: 403 });
  });

  it("returns context for a valid owner", async () => {
    setMockSession(buildSession(fixtures.ownerA, fixtures.orgA));
    const ctx = await requireOrgMod.requireOrg();
    expect(ctx.role).toBe("owner");
    expect(ctx.orgId).toBe(fixtures.orgA);
    expect(ctx.businessId).toBe(fixtures.businessA);
    expect(ctx.session.user.id).toBe(fixtures.ownerA);
  });

  it("returns context for a valid admin", async () => {
    setMockSession(buildSession(fixtures.adminA, fixtures.orgA));
    const ctx = await requireOrgMod.requireOrg();
    expect(ctx.role).toBe("admin");
    expect(ctx.orgId).toBe(fixtures.orgA);
    expect(ctx.businessId).toBe(fixtures.businessA);
  });

  it("returns context for a valid member", async () => {
    setMockSession(buildSession(fixtures.memberA, fixtures.orgA));
    const ctx = await requireOrgMod.requireOrg();
    expect(ctx.role).toBe("member");
    expect(ctx.orgId).toBe(fixtures.orgA);
    expect(ctx.businessId).toBe(fixtures.businessA);
  });

  it("throws 404 when org has no business profile", async () => {
    // Create an org without a business
    const orphanOrg = await db.organization.create({
      data: { id: "org-orphan-rbac", name: "Orphan", slug: "org-orphan-rbac" },
    });
    const orphanUser = await db.user.create({
      data: { name: "Orphan", email: "orphan-rbac@test.test", emailVerified: true },
    });
    await db.member.create({
      data: { organizationId: orphanOrg.id, userId: orphanUser.id, role: "owner" },
    });

    setMockSession(buildSession(orphanUser.id, orphanOrg.id));
    await expect(requireOrgMod.requireOrg()).rejects.toMatchObject({ status: 404 });
  });

  // ---- Email-verification guard (B1) --------------------------------------

  it("requireOrg throws 403 'Email not verified' before any org resolution", async () => {
    setMockSession({
      user: { id: fixtures.ownerA, name: "Owner A", email: "o@a.test", emailVerified: false },
      session: { activeOrganizationId: fixtures.orgA, mfaVerified: true },
    });
    await expect(requireOrgMod.requireOrg()).rejects.toMatchObject({
      status: 403,
      message: "Email not verified",
    });
  });

  it("requireOrgPage redirects an unverified session to /auth/verify-email", async () => {
    setMockSession({
      user: { id: fixtures.ownerA, name: "Owner A", email: "o@a.test", emailVerified: false },
      session: { activeOrganizationId: fixtures.orgA, mfaVerified: true },
    });
    const err = await requireOrgMod.requireOrgPage().then(
      () => null,
      (e: unknown) => e,
    );
    // next/navigation redirect() throws an error whose digest carries the target.
    expect(String((err as { digest?: string } | null)?.digest ?? err)).toContain(
      "/auth/verify-email",
    );
  });

  it("requireApiUser throws 403 'Email not verified' before 2FA", async () => {
    setMockSession({
      user: { id: fixtures.ownerA, name: "Owner A", email: "o@a.test", emailVerified: false },
      session: { activeOrganizationId: fixtures.orgA, mfaVerified: true },
    });
    await expect(sessionMod.requireApiUser()).rejects.toMatchObject({
      status: 403,
      message: "Email not verified",
    });
  });

  it("requireApiUser passes when emailVerified is undefined (legacy/mocked sessions)", async () => {
    setMockSession(buildSession(fixtures.ownerA, fixtures.orgA));
    const result = await sessionMod.requireApiUser();
    expect(result.user.id).toBe(fixtures.ownerA);
  });
});

// =========================================================================
// PART 3 — API route handlers (requireOrg + authorize + DB)
// =========================================================================

// Helper: build a mock session and set it, returning the userId + orgId
function sessionFor(userId: string, orgId: string) {
  setMockSession(buildSession(userId, orgId));
  return { userId, orgId };
}

// ---- GET /api/quotations -------------------------------------------------

describe("GET /api/quotations", () => {
  it("owner gets 200 with their quotations", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.items.map((q: any) => q.id)).toContain(fixtures.quoteA);
  });

  it("unauthenticated gets 401", async () => {
    setMockSession(undefined);
    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any);
    expect(res.status).toBe(401);
  });

  it("unverified session gets 403 'Email not verified' (B1 guard)", async () => {
    setMockSession({
      user: { id: fixtures.ownerA, name: "Owner A", email: "o@a.test", emailVerified: false },
      session: { activeOrganizationId: fixtures.orgA, mfaVerified: true },
    });
    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toBe("Email not verified");
  });

  it("auto-resolves org when no activeOrganizationId but user owns a business", async () => {
    setMockSession({
      user: { id: fixtures.ownerA, name: "Owner A", email: "o@a.test" },
      session: { activeOrganizationId: null, mfaVerified: true },
    });
    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
  });

  it("no activeOrganizationId and no business gets 400", async () => {
    setMockSession({
      user: { id: fixtures.memberA, name: "Member A", email: "m@a.test" },
      session: { activeOrganizationId: null, mfaVerified: true },
    });
    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any);
    expect(res.status).toBe(400);
  });
});

// ---- GET /api/events (lightweight SSE auth) ------------------------------

describe("GET /api/events", () => {
  it("unauthenticated gets 401", async () => {
    setMockSession(undefined);
    const res = await eventsRoute.GET();
    expect(res.status).toBe(401);
  });

  it("unverified session gets 403 before opening the stream (B1 guard)", async () => {
    setMockSession({
      user: { id: fixtures.ownerA, name: "Owner A", email: "o@a.test", emailVerified: false },
      session: { activeOrganizationId: fixtures.orgA, mfaVerified: true },
    });
    const res = await eventsRoute.GET();
    expect(res.status).toBe(403);
    expect(await res.text()).toBe("Email not verified");
  });
});

// ---- POST /api/quotations ------------------------------------------------

describe("POST /api/quotations", () => {
  it("owner creates a quotation successfully", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/quotations", {
      title: "New Quote from RBAC test",
    });
    const res = await quotationsRoute.POST(req as any);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.quote.title).toBe("New Quote from RBAC test");
    expect(body.data.quote.businessId).toBe(fixtures.businessA);
  });

  it("unauthenticated gets 401", async () => {
    setMockSession(undefined);
    const req = makeReq("POST", "http://localhost/api/quotations", { title: "X" });
    const res = await quotationsRoute.POST(req as any);
    expect(res.status).toBe(401);
  });

  it("invalid body gets 400", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/quotations", {
      title: 12345, // wrong type
    });
    const res = await quotationsRoute.POST(req as any);
    expect(res.status).toBe(400);
  });
});

// ---- GET /api/quotations/[id] --------------------------------------------

describe("GET /api/quotations/[id]", () => {
  it("owner can read their own quotation", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("GET", `http://localhost/api/quotations/${fixtures.quoteA}`);
    const res = await quotationIdRoute.GET(req as any, {
      params: Promise.resolve({ id: fixtures.quoteA }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.quote.id).toBe(fixtures.quoteA);
  });

  it("owner gets 404 for other tenant's quotation", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("GET", `http://localhost/api/quotations/${fixtures.quoteB}`);
    const res = await quotationIdRoute.GET(req as any, {
      params: Promise.resolve({ id: fixtures.quoteB }),
    });
    expect(res.status).toBe(404);
  });

  it("unauthenticated gets 401", async () => {
    setMockSession(undefined);
    const req = makeReq("GET", `http://localhost/api/quotations/${fixtures.quoteA}`);
    const res = await quotationIdRoute.GET(req as any, {
      params: Promise.resolve({ id: fixtures.quoteA }),
    });
    expect(res.status).toBe(401);
  });
});

// ---- PATCH /api/quotations/[id] ------------------------------------------

describe("PATCH /api/quotations/[id]", () => {
  it("owner can update their own quotation", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("PATCH", `http://localhost/api/quotations/${fixtures.quoteA}`, {
      fields: { title: "Updated Quote A1" },
    });
    const res = await quotationIdRoute.PATCH(req as any, {
      params: Promise.resolve({ id: fixtures.quoteA }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.quote.title).toBe("Updated Quote A1");
  });

  it("unauthenticated gets 401", async () => {
    setMockSession(undefined);
    const req = makeReq("PATCH", `http://localhost/api/quotations/${fixtures.quoteA}`, {
      fields: { title: "Hacked" },
    });
    const res = await quotationIdRoute.PATCH(req as any, {
      params: Promise.resolve({ id: fixtures.quoteA }),
    });
    expect(res.status).toBe(401);
  });

  it("owner gets 404 for other tenant's quotation", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("PATCH", `http://localhost/api/quotations/${fixtures.quoteB}`, {
      fields: { title: "Hacked" },
    });
    const res = await quotationIdRoute.PATCH(req as any, {
      params: Promise.resolve({ id: fixtures.quoteB }),
    });
    expect(res.status).toBe(404);
  });
});

// ---- DELETE /api/quotations/[id] -----------------------------------------

describe("DELETE /api/quotations/[id]", () => {
  it("owner can archive their own quotation", async () => {
    // Create a fresh quote to archive so we don't affect other tests
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const createReq = makeReq("POST", "http://localhost/api/quotations", {
      title: "Quote to archive",
    });
    const createRes = await quotationsRoute.POST(createReq as any);
    const createBody = await createRes.json();
    const quoteToArchive = createBody.data.quote.id;

    sessionFor(fixtures.ownerA, fixtures.orgA);
    const deleteReq = makeReq("DELETE", `http://localhost/api/quotations/${quoteToArchive}`);
    const res = await quotationIdRoute.DELETE(deleteReq as any, {
      params: Promise.resolve({ id: quoteToArchive }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.quote.status).toBe("ARCHIVED");
  });

  it("unauthenticated gets 401", async () => {
    setMockSession(undefined);
    const req = makeReq("DELETE", `http://localhost/api/quotations/${fixtures.quoteA}`);
    const res = await quotationIdRoute.DELETE(req as any, {
      params: Promise.resolve({ id: fixtures.quoteA }),
    });
    expect(res.status).toBe(401);
  });
});

// ---- GET /api/clients ----------------------------------------------------

describe("GET /api/clients", () => {
  it("owner gets 200 with their clients", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("GET", "http://localhost/api/clients");
    const res = await clientsRoute.GET(req as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.items.map((c: any) => c.id)).toContain(fixtures.clientA);
  });

  it("unauthenticated gets 401", async () => {
    setMockSession(undefined);
    const req = makeReq("GET", "http://localhost/api/clients");
    const res = await clientsRoute.GET(req as any);
    expect(res.status).toBe(401);
  });
});

// ---- POST /api/clients ---------------------------------------------------

describe("POST /api/clients", () => {
  it("owner creates a client successfully", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/clients", {
      name: "New RBAC Client",
    });
    const res = await clientsRoute.POST(req as any);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.client.name).toBe("New RBAC Client");
    expect(body.data.client.businessId).toBe(fixtures.businessA);
  });

  it("unauthenticated gets 401", async () => {
    setMockSession(undefined);
    const req = makeReq("POST", "http://localhost/api/clients", { name: "X" });
    const res = await clientsRoute.POST(req as any);
    expect(res.status).toBe(401);
  });

  it("invalid body gets 400", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/clients", {
      name: "", // min 1 violation
    });
    const res = await clientsRoute.POST(req as any);
    expect(res.status).toBe(400);
  });
});

// ---- GET /api/clients/[id] -----------------------------------------------

describe("GET /api/clients/[id]", () => {
  it("owner can read their own client", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("GET", `http://localhost/api/clients/${fixtures.clientA}`);
    const res = await clientIdRoute.GET(req as any, {
      params: Promise.resolve({ id: fixtures.clientA }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.client.id).toBe(fixtures.clientA);
  });

  it("owner gets 404 for other tenant's client", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("GET", `http://localhost/api/clients/${fixtures.clientB}`);
    const res = await clientIdRoute.GET(req as any, {
      params: Promise.resolve({ id: fixtures.clientB }),
    });
    expect(res.status).toBe(404);
  });

  it("unauthenticated gets 401", async () => {
    setMockSession(undefined);
    const req = makeReq("GET", `http://localhost/api/clients/${fixtures.clientA}`);
    const res = await clientIdRoute.GET(req as any, {
      params: Promise.resolve({ id: fixtures.clientA }),
    });
    expect(res.status).toBe(401);
  });
});

// ---- PATCH /api/clients/[id] ---------------------------------------------

describe("PATCH /api/clients/[id]", () => {
  it("owner can update their own client", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("PATCH", `http://localhost/api/clients/${fixtures.clientA}`, {
      name: "Updated Client A1",
    });
    const res = await clientIdRoute.PATCH(req as any, {
      params: Promise.resolve({ id: fixtures.clientA }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.client.name).toBe("Updated Client A1");
  });

  it("owner gets 404 for other tenant's client", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("PATCH", `http://localhost/api/clients/${fixtures.clientB}`, {
      name: "Hacked",
    });
    const res = await clientIdRoute.PATCH(req as any, {
      params: Promise.resolve({ id: fixtures.clientB }),
    });
    expect(res.status).toBe(404);
  });

  it("unauthenticated gets 401", async () => {
    setMockSession(undefined);
    const req = makeReq("PATCH", `http://localhost/api/clients/${fixtures.clientA}`, {
      name: "Hacked",
    });
    const res = await clientIdRoute.PATCH(req as any, {
      params: Promise.resolve({ id: fixtures.clientA }),
    });
    expect(res.status).toBe(401);
  });
});

// ---- DELETE /api/clients/[id] --------------------------------------------

describe("DELETE /api/clients/[id]", () => {
  it("owner can soft-delete their own client", async () => {
    // Create a fresh client to delete
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const createReq = makeReq("POST", "http://localhost/api/clients", {
      name: "Client to delete",
    });
    const createRes = await clientsRoute.POST(createReq as any);
    const createBody = await createRes.json();
    const clientToDelete = createBody.data.client.id;

    sessionFor(fixtures.ownerA, fixtures.orgA);
    const deleteReq = makeReq("DELETE", `http://localhost/api/clients/${clientToDelete}`);
    const res = await clientIdRoute.DELETE(deleteReq as any, {
      params: Promise.resolve({ id: clientToDelete }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.deleted).toBe(true);
  });

  it("owner gets 404 for other tenant's client", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("DELETE", `http://localhost/api/clients/${fixtures.clientB}`);
    const res = await clientIdRoute.DELETE(req as any, {
      params: Promise.resolve({ id: fixtures.clientB }),
    });
    expect(res.status).toBe(404);
  });

  it("unauthenticated gets 401", async () => {
    setMockSession(undefined);
    const req = makeReq("DELETE", `http://localhost/api/clients/${fixtures.clientA}`);
    const res = await clientIdRoute.DELETE(req as any, {
      params: Promise.resolve({ id: fixtures.clientA }),
    });
    expect(res.status).toBe(401);
  });
});

// =========================================================================
// PART 4 — Cross-tenant isolation via API
// =========================================================================

describe("cross-tenant isolation via API", () => {
  it("ownerA cannot read ownerB's quotation", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("GET", `http://localhost/api/quotations/${fixtures.quoteB}`);
    const res = await quotationIdRoute.GET(req as any, {
      params: Promise.resolve({ id: fixtures.quoteB }),
    });
    expect(res.status).toBe(404);
  });

  it("ownerA cannot update ownerB's client", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("PATCH", `http://localhost/api/clients/${fixtures.clientB}`, {
      name: "Hacked from A",
    });
    const res = await clientIdRoute.PATCH(req as any, {
      params: Promise.resolve({ id: fixtures.clientB }),
    });
    expect(res.status).toBe(404);
  });

  it("ownerA cannot delete ownerB's client", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("DELETE", `http://localhost/api/clients/${fixtures.clientB}`);
    const res = await clientIdRoute.DELETE(req as any, {
      params: Promise.resolve({ id: fixtures.clientB }),
    });
    expect(res.status).toBe(404);
  });

  it("ownerA cannot archive ownerB's quotation", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("DELETE", `http://localhost/api/quotations/${fixtures.quoteB}`);
    const res = await quotationIdRoute.DELETE(req as any, {
      params: Promise.resolve({ id: fixtures.quoteB }),
    });
    expect(res.status).toBe(404);
  });

  it("ownerA's list never includes ownerB's data", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const qReq = makeReq("GET", "http://localhost/api/quotations");
    const qRes = await quotationsRoute.GET(qReq as any);
    const qBody = await qRes.json();
    // Quotations list is scoped by businessId from ownerId
    expect(qBody.data.items.every((q: any) => q.businessId === fixtures.businessA)).toBe(true);
    expect(qBody.data.items.some((q: any) => q.id === fixtures.quoteB)).toBe(false);

    const cReq = makeReq("GET", "http://localhost/api/clients");
    const cRes = await clientsRoute.GET(cReq as any);
    const cBody = await cRes.json();
    // Client list is scoped by businessId from ownerId — ownerB's client won't appear
    expect(cBody.data.items.some((c: any) => c.name === "Client B1")).toBe(false);
    // OwnerA's client should appear
    expect(cBody.data.items.some((c: any) => c.id === fixtures.clientA)).toBe(true);
  });

  it("ownerB cannot read ownerA's quotation", async () => {
    sessionFor(fixtures.ownerB, fixtures.orgB);
    const req = makeReq("GET", `http://localhost/api/quotations/${fixtures.quoteA}`);
    const res = await quotationIdRoute.GET(req as any, {
      params: Promise.resolve({ id: fixtures.quoteA }),
    });
    expect(res.status).toBe(404);
  });

  it("ownerB cannot update ownerA's client", async () => {
    sessionFor(fixtures.ownerB, fixtures.orgB);
    const req = makeReq("PATCH", `http://localhost/api/clients/${fixtures.clientA}`, {
      name: "Hacked from B",
    });
    const res = await clientIdRoute.PATCH(req as any, {
      params: Promise.resolve({ id: fixtures.clientA }),
    });
    expect(res.status).toBe(404);
  });
});

// =========================================================================
// PART 5 — Admin / Member RBAC enforcement via API
// =========================================================================

describe("admin role via API", () => {
  it("admin can GET /api/quotations (quotation:read allowed)", async () => {
    // Admin is a member of orgA — but listQuotations resolves business from
    // ownerId, so admin (who doesn't own businessA) gets 404 from the DAO.
    // The RBAC check itself passes; the 404 confirms the data boundary.
    sessionFor(fixtures.adminA, fixtures.orgA);
    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any);
    // 404 because adminA has no business profile, but NOT 403 (RBAC passed)
    expect(res.status).not.toBe(403);
  });

  it("admin can GET /api/clients (client:read allowed)", async () => {
    sessionFor(fixtures.adminA, fixtures.orgA);
    const req = makeReq("GET", "http://localhost/api/clients");
    const res = await clientsRoute.GET(req as any);
    expect(res.status).not.toBe(403);
  });

  it("admin can POST /api/quotations (quotation:create allowed)", async () => {
    sessionFor(fixtures.adminA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/quotations", {
      title: "Admin quote",
    });
    const res = await quotationsRoute.POST(req as any);
    // 404 from DAO (admin doesn't own a business), but NOT 403
    expect(res.status).not.toBe(403);
  });

  it("admin can POST /api/clients (client:create allowed)", async () => {
    sessionFor(fixtures.adminA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/clients", {
      name: "Admin client",
    });
    const res = await clientsRoute.POST(req as any);
    expect(res.status).not.toBe(403);
  });

  it("admin can PATCH /api/quotations/[id] (quotation:update allowed)", async () => {
    sessionFor(fixtures.adminA, fixtures.orgA);
    const req = makeReq("PATCH", `http://localhost/api/quotations/${fixtures.quoteA}`, {
      fields: { title: "Admin updated" },
    });
    const res = await quotationIdRoute.PATCH(req as any, {
      params: Promise.resolve({ id: fixtures.quoteA }),
    });
    expect(res.status).not.toBe(403);
  });

  it("admin can DELETE /api/quotations/[id] (quotation:delete allowed)", async () => {
    // Create a fresh quote for admin to archive
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const createReq = makeReq("POST", "http://localhost/api/quotations", {
      title: "Quote for admin delete",
    });
    const createRes = await quotationsRoute.POST(createReq as any);
    const createBody = await createRes.json();
    const quoteId = createBody.data.quote.id;

    sessionFor(fixtures.adminA, fixtures.orgA);
    const deleteReq = makeReq("DELETE", `http://localhost/api/quotations/${quoteId}`);
    const res = await quotationIdRoute.DELETE(deleteReq as any, {
      params: Promise.resolve({ id: quoteId }),
    });
    expect(res.status).not.toBe(403);
  });
});

describe("member role via API", () => {
  it("member can GET /api/quotations (quotation:read allowed)", async () => {
    sessionFor(fixtures.memberA, fixtures.orgA);
    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any);
    expect(res.status).not.toBe(403);
  });

  it("member can POST /api/quotations (quotation:create allowed)", async () => {
    sessionFor(fixtures.memberA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/quotations", {
      title: "Member quote",
    });
    const res = await quotationsRoute.POST(req as any);
    expect(res.status).not.toBe(403);
  });

  it("member can GET /api/clients (client:read allowed)", async () => {
    sessionFor(fixtures.memberA, fixtures.orgA);
    const req = makeReq("GET", "http://localhost/api/clients");
    const res = await clientsRoute.GET(req as any);
    expect(res.status).not.toBe(403);
  });

  it("member can POST /api/clients (client:create allowed)", async () => {
    sessionFor(fixtures.memberA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/clients", {
      name: "Member client",
    });
    const res = await clientsRoute.POST(req as any);
    expect(res.status).not.toBe(403);
  });

  it("member CANNOT DELETE /api/quotations/[id] (quotation:delete denied)", async () => {
    sessionFor(fixtures.memberA, fixtures.orgA);
    const req = makeReq("DELETE", `http://localhost/api/quotations/${fixtures.quoteA}`);
    const res = await quotationIdRoute.DELETE(req as any, {
      params: Promise.resolve({ id: fixtures.quoteA }),
    });
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain("Forbidden");
  });

  it("member CANNOT PATCH /api/clients/[id] (client:update denied)", async () => {
    sessionFor(fixtures.memberA, fixtures.orgA);
    const req = makeReq("PATCH", `http://localhost/api/clients/${fixtures.clientA}`, {
      name: "Member hacked",
    });
    const res = await clientIdRoute.PATCH(req as any, {
      params: Promise.resolve({ id: fixtures.clientA }),
    });
    expect(res.status).toBe(403);
  });

  it("member CANNOT DELETE /api/clients/[id] (client:delete denied)", async () => {
    sessionFor(fixtures.memberA, fixtures.orgA);
    const req = makeReq("DELETE", `http://localhost/api/clients/${fixtures.clientA}`);
    const res = await clientIdRoute.DELETE(req as any, {
      params: Promise.resolve({ id: fixtures.clientA }),
    });
    expect(res.status).toBe(403);
  });
});

// =========================================================================
// PART 6 — Edge cases
// =========================================================================

describe("edge cases", () => {
  it("non-existent quotation ID returns 404 (not 403)", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("GET", "http://localhost/api/quotations/non-existent-id");
    const res = await quotationIdRoute.GET(req as any, {
      params: Promise.resolve({ id: "non-existent-id" }),
    });
    expect(res.status).toBe(404);
  });

  it("non-existent client ID returns 404 (not 403)", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("GET", "http://localhost/api/clients/non-existent-id");
    const res = await clientIdRoute.GET(req as any, {
      params: Promise.resolve({ id: "non-existent-id" }),
    });
    expect(res.status).toBe(404);
  });

  it("org with no business returns 404 from requireOrg", async () => {
    // Create an org with a member but no business
    const emptyOrg = await db.organization.create({
      data: { id: "org-empty-rbac", name: "Empty", slug: "org-empty-rbac" },
    });
    const emptyUser = await db.user.create({
      data: { name: "Empty User", email: "empty-rbac@test.test", emailVerified: true },
    });
    await db.member.create({
      data: { organizationId: emptyOrg.id, userId: emptyUser.id, role: "owner" },
    });

    sessionFor(emptyUser.id, emptyOrg.id);
    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any);
    expect(res.status).toBe(404);
  });

  it("setting session to null mid-test properly resets", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    let req = makeReq("GET", "http://localhost/api/quotations");
    let res = await quotationsRoute.GET(req as any);
    expect(res.status).toBe(200);

    setMockSession(undefined);
    req = makeReq("GET", "http://localhost/api/quotations");
    res = await quotationsRoute.GET(req as any);
    expect(res.status).toBe(401);
  });
});

// =========================================================================
// PART 7 — §6 authorisation remediation (R-01, R-03, R-05, R-06)
// =========================================================================

describe("POST /api/team-members/[id]/permissions (R-01)", () => {
  it("admin cannot grant permissions (owner-only)", async () => {
    sessionFor(fixtures.adminA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/team-members/x/permissions", {
      userId: fixtures.memberA,
      permissions: ["quotation:delete"],
    });
    const res = await permissionsRoute.POST(req as any);
    expect(res.status).toBe(403);
  });

  it("member cannot grant permissions (owner-only)", async () => {
    sessionFor(fixtures.memberA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/team-members/x/permissions", {
      userId: fixtures.adminA,
      permissions: ["quotation:delete"],
    });
    const res = await permissionsRoute.POST(req as any);
    expect(res.status).toBe(403);
  });

  it("owner cannot self-grant", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/team-members/x/permissions", {
      userId: fixtures.ownerA,
      permissions: ["quotation:delete"],
    });
    const res = await permissionsRoute.POST(req as any);
    expect(res.status).toBe(403);
    const body = await res.json();
    expect(body.error).toContain("own permissions");
  });

  it("rejects non-allowlisted permissions with 422", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/team-members/x/permissions", {
      userId: fixtures.memberA,
      permissions: ["settings:update"],
    });
    const res = await permissionsRoute.POST(req as any);
    expect(res.status).toBe(422);
    const body = await res.json();
    expect(body.details.permissions).toEqual(["settings:update"]);
  });

  it("returns 404 when target is not a team member of this org", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/team-members/x/permissions", {
      userId: fixtures.ownerB,
      permissions: ["quotation:delete"],
    });
    const res = await permissionsRoute.POST(req as any);
    expect(res.status).toBe(404);
  });

  it("owner grants allowlisted permissions to a member", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/team-members/x/permissions", {
      userId: fixtures.memberA,
      permissions: ["quotation:delete", "dashboard:visibility"],
    });
    const res = await permissionsRoute.POST(req as any);
    expect(res.status).toBe(200);

    const teamMember = await db.teamMember.findFirst({
      where: { userId: fixtures.memberA, team: { organizationId: fixtures.orgA } },
    });
    const rows = await db.teamMemberPermission.findMany({
      where: { teamMemberId: teamMember!.id },
      select: { permission: true },
    });
    expect(rows.map((r) => r.permission).sort()).toEqual(["dashboard:visibility", "quotation:delete"]);
  });
});

describe("POST /api/privacy/erasure + export (R-06)", () => {
  it("member cannot trigger erasure (client:delete tier)", async () => {
    sessionFor(fixtures.memberA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/privacy/erasure", {
      clientId: fixtures.clientA,
    });
    const res = await erasureRoute.POST(req as any);
    expect(res.status).toBe(403);
  });

  it("member cannot trigger export (client:update tier)", async () => {
    sessionFor(fixtures.memberA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/privacy/export", {
      clientId: fixtures.clientA,
    });
    const res = await exportRoute.POST(req as any);
    expect(res.status).toBe(403);
  });

  it("admin passes the erasure permission gate (invalid body → 400, not 403)", async () => {
    sessionFor(fixtures.adminA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/privacy/erasure", {});
    const res = await erasureRoute.POST(req as any);
    expect(res.status).toBe(400);
    expect(res.status).not.toBe(403);
  });

  it("admin passes the export permission gate (invalid body → 400, not 403)", async () => {
    sessionFor(fixtures.adminA, fixtures.orgA);
    const req = makeReq("POST", "http://localhost/api/privacy/export", {});
    const res = await exportRoute.POST(req as any);
    expect(res.status).toBe(400);
    expect(res.status).not.toBe(403);
  });
});

describe("GET /api/team/[teamId]/members (R-05)", () => {
  it("returns members for a team in the caller's org", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("GET", `http://localhost/api/team/${fixtures.teamA}/members`);
    const res = await teamMembersRoute.GET(req as any, {
      params: Promise.resolve({ teamId: fixtures.teamA }),
    });
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data.members.map((m: { email: string }) => m.email)).toContain(
      "rbac-member-a@test.test",
    );
  });

  it("404 for another org's team", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("GET", `http://localhost/api/team/${fixtures.teamB}/members`);
    const res = await teamMembersRoute.GET(req as any, {
      params: Promise.resolve({ teamId: fixtures.teamB }),
    });
    expect(res.status).toBe(404);
  });
});

describe("GET /api/audit (R-03)", () => {
  it("excludes other tenants' null-businessId rows", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const req = makeReq("GET", "http://localhost/api/audit?limit=100");
    const res = await auditRoute.GET(req as any);
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);

    const signin = body.data.items.filter(
      (i: { action: string; userEmail: string | null }) => i.action === "auth.signin_success",
    );
    // Own null-businessId row visible…
    expect(signin.some((i: { userEmail: string | null }) => i.userEmail === "rbac-owner-a@test.test")).toBe(true);
    // …other tenant's null-businessId row hidden (the R-03 regression).
    expect(signin.some((i: { userEmail: string | null }) => i.userEmail === "rbac-owner-b@test.test")).toBe(false);
    // No cross-tenant business rows leak either.
    expect(body.data.items.every((i: { userEmail: string | null }) => i.userEmail !== "rbac-owner-b@test.test")).toBe(true);
  });
});

describe("Settings → Email API (email:configure)", () => {
  const EMAIL_PAYLOAD = {
    provider: "GMAIL",
    fromName: "RBAC Owner",
    fromEmail: "owner@email-rbac.test",
    smtpHost: "smtp.example.com",
    smtpPort: 587,
    smtpSecure: false,
    smtpUser: "owner@email-rbac.test",
    smtpPass: "mailbox-secret",
    imapEnabled: false,
  };

  it("member cannot read the email settings (settings:read)", async () => {
    sessionFor(fixtures.memberA, fixtures.orgA);
    const res = await emailSettingsRoute.GET();
    expect(res.status).toBe(403);
  });

  it("member cannot save the email account (email:configure)", async () => {
    sessionFor(fixtures.memberA, fixtures.orgA);
    const res = await emailSettingsRoute.PUT(
      makeReq("PUT", "http://localhost/api/settings/email", EMAIL_PAYLOAD) as never,
    );
    expect(res.status).toBe(403);
  });

  it("admin can save and the response never carries the password", async () => {
    sessionFor(fixtures.adminA, fixtures.orgA);
    const put = await emailSettingsRoute.PUT(
      makeReq("PUT", "http://localhost/api/settings/email", EMAIL_PAYLOAD) as never,
    );
    expect(put.status).toBe(200);
    const putBody = await put.json();
    expect(putBody.data.config.hasPassword).toBe(true);
    expect(JSON.stringify(putBody)).not.toContain("mailbox-secret");

    const row = await db.businessEmailConfig.findUniqueOrThrow({
      where: { businessId: fixtures.businessA },
    });
    expect(row.smtpPass).not.toBe("mailbox-secret");

    const get = await emailSettingsRoute.GET();
    expect(get.status).toBe(200);
    const getBody = await get.json();
    expect(getBody.data.config.hasPassword).toBe(true);
    expect(getBody.data.canEdit).toBe(true);
    expect(JSON.stringify(getBody)).not.toContain("mailbox-secret");
    expect(JSON.stringify(getBody)).not.toContain(row.smtpPass);
  });

  it("another tenant cannot read or delete the stored account", async () => {
    sessionFor(fixtures.ownerB, fixtures.orgB);
    const get = await emailSettingsRoute.GET();
    expect(get.status).toBe(200);
    const body = await get.json();
    expect(body.data.config).toBeNull();

    const del = await emailSettingsRoute.DELETE(makeReq("DELETE", "http://localhost/api/settings/email") as never);
    expect(del.status).toBe(200);
    expect((await del.json()).data.deleted).toBe(false);

    const stillThere = await db.businessEmailConfig.findUnique({
      where: { businessId: fixtures.businessA },
    });
    expect(stillThere).not.toBeNull();
  });

  it("owner can delete the business email account", async () => {
    sessionFor(fixtures.ownerA, fixtures.orgA);
    const del = await emailSettingsRoute.DELETE(makeReq("DELETE", "http://localhost/api/settings/email") as never);
    expect(del.status).toBe(200);
    expect((await del.json()).data.deleted).toBe(true);
    expect(await db.businessEmailConfig.findUnique({ where: { businessId: fixtures.businessA } })).toBeNull();
  });
});
