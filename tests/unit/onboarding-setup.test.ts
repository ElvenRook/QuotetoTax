/**
 * Tests for the onboarding setup flow and org-aware business resolution.
 *
 * Verifies:
 *   1. POST /api/onboarding/setup creates org + business + membership atomically
 *   2. The route is idempotent (skips if business already exists)
 *   3. requireOrg() resolves the correct business when switching orgs
 *   4. listQuotations returns data scoped to the active org's business
 */

import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

// ---------------------------------------------------------------------------
// 1. Environment — must be set before ANY app import
// ---------------------------------------------------------------------------

const DB_PATH = path.join(os.tmpdir(), `qtt-onboarding-test-${process.pid}.db`);

process.env.DATABASE_URL = `file:${DB_PATH.replace(/\\/g, "/")}`;
process.env.WEBHOOK_SECRET = "onboarding-test-webhook-secret";

// ---------------------------------------------------------------------------
// 2. Mocks
// ---------------------------------------------------------------------------

vi.mock("server-only", () => ({}));

vi.mock("next/headers", () => ({
  headers: vi.fn().mockResolvedValue(new Headers()),
}));

const { mockSession } = vi.hoisted(() => ({
  mockSession: { value: undefined as unknown },
}));

vi.mock("@/server/auth", () => ({
  auth: {
    api: {
      getSession: vi.fn().mockImplementation(() => mockSession.value),
    },
  },
}));

// ---------------------------------------------------------------------------
// 3. Dynamic imports
// ---------------------------------------------------------------------------

let db: PrismaClient;
let onboardingRoute: typeof import("@/app/api/onboarding/setup/route");
let quotationsRoute: typeof import("@/app/api/quotations/route");
let clientsRoute: typeof import("@/app/api/clients/route");

function setMockSession(session: unknown) {
  mockSession.value = session;
}

function buildSession(userId: string, orgId?: string) {
  return {
    user: { id: userId, name: "Test User", email: "test@test.test" },
    session: { activeOrganizationId: orgId ?? null },
  };
}

function makeReq(method: string, url: string, body?: unknown): Request {
  const headers: Record<string, string> = { "x-forwarded-for": "127.0.0.1" };
  const init: RequestInit = { method, headers };
  if (body !== undefined && method !== "GET") {
    init.body = JSON.stringify(body);
    headers["content-type"] = "application/json";
  }
  return new Request(url, init);
}

// ---------------------------------------------------------------------------
// 4. Setup / teardown
// ---------------------------------------------------------------------------

beforeAll(async () => {
  execSync("npx prisma db push --skip-generate --accept-data-loss", {
    cwd: process.cwd(),
    env: process.env,
    stdio: "pipe",
  });

  [db, onboardingRoute, quotationsRoute, clientsRoute] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/app/api/onboarding/setup/route"),
    import("@/app/api/quotations/route"),
    import("@/app/api/clients/route"),
  ]);
});

afterAll(async () => {
  await db.$disconnect();
  try {
    fs.unlinkSync(DB_PATH);
    fs.unlinkSync(DB_PATH + "-journal");
  } catch {
    // ignore
  }
});

// ---------------------------------------------------------------------------
// 5. Tests
// ---------------------------------------------------------------------------

describe("POST /api/onboarding/setup", () => {
  let testUser: { id: string };

  beforeEach(async () => {
    // Clean slate
    await db.quotationLineItem.deleteMany();
    await db.quotation.deleteMany();
    await db.invoiceLineItem.deleteMany();
    await db.invoice.deleteMany();
    await db.client.deleteMany();
    await db.member.deleteMany();
    await db.businessSettings.deleteMany();
    await db.business.deleteMany();
    await db.organization.deleteMany();
    await db.session.deleteMany();
    await db.account.deleteMany();
    await db.user.deleteMany();

    testUser = await db.user.create({
      data: { name: "Test Owner", email: `onboard-${Date.now()}@test.test`, emailVerified: true },
    });
  });

  it("creates org, business, membership, and settings in one transaction", async () => {
    setMockSession(buildSession(testUser.id));

    const req = makeReq("POST", "http://localhost/api/onboarding/setup", {
      name: "ACME Plumbing",
      contactName: "Jane Doe",
      phone: "020 1234 5678",
      email: "jane@acme.test",
      city: "London",
      postcode: "SW1A 1AA",
    });

    const res = await onboardingRoute.POST(req as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.ok).toBe(true);
    expect(body.data.businessId).toBeDefined();
    expect(body.data.orgId).toBeDefined();

    // Verify org was created
    const org = await db.organization.findUnique({ where: { id: body.data.orgId } });
    expect(org).not.toBeNull();
    expect(org!.name).toBe("ACME Plumbing");

    // Verify business was created and linked to org
    const business = await db.business.findUnique({ where: { id: body.data.businessId } });
    expect(business).not.toBeNull();
    expect(business!.organizationId).toBe(body.data.orgId);
    expect(business!.ownerId).toBe(testUser.id);
    expect(business!.name).toBe("ACME Plumbing");

    // Verify membership was created
    const member = await db.member.findFirst({
      where: { organizationId: body.data.orgId, userId: testUser.id },
    });
    expect(member).not.toBeNull();
    expect(member!.role).toBe("owner");

    // Verify settings were created
    const settings = await db.businessSettings.findFirst({
      where: { businessId: body.data.businessId },
    });
    expect(settings).not.toBeNull();
  });

  it("is idempotent — returns early if business already exists", async () => {
    setMockSession(buildSession(testUser.id));

    const req = makeReq("POST", "http://localhost/api/onboarding/setup", {
      name: "First Business",
    });

    // First call creates
    const res1 = await onboardingRoute.POST(req as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(res1.status).toBe(201);
    const body1 = await res1.json();

    // Second call returns early
    const req2 = makeReq("POST", "http://localhost/api/onboarding/setup", {
      name: "Second Business",
    });
    const res2 = await onboardingRoute.POST(req2 as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(res2.status).toBe(200);
    const body2 = await res2.json();
    expect(body2.data.alreadySetup).toBe(true);
    expect(body2.data.businessId).toBe(body1.data.businessId);

    // Only one business should exist
    const count = await db.business.count({ where: { ownerId: testUser.id } });
    expect(count).toBe(1);
  });

  it("rejects unauthenticated requests", async () => {
    setMockSession(undefined);

    const req = makeReq("POST", "http://localhost/api/onboarding/setup", {
      name: "No Auth Business",
    });

    const res = await onboardingRoute.POST(req as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(res.status).toBe(401);
  });

  it("validates required fields", async () => {
    setMockSession(buildSession(testUser.id));

    const req = makeReq("POST", "http://localhost/api/onboarding/setup", {
      name: "", // empty name
    });

    const res = await onboardingRoute.POST(req as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(res.status).toBe(400);
  });
});

describe("Org-aware data resolution", () => {
  let ownerA: { id: string };
  let orgA: string;
  let businessA: string;
  let orgB: string;
  let businessB: string;

  beforeAll(async () => {
    // Create two orgs with businesses for the same owner
    ownerA = await db.user.create({
      data: { name: "Multi Org Owner", email: `multiorg-${Date.now()}@test.test`, emailVerified: true },
    });

    const orgAResult = await db.organization.create({
      data: { id: `org-a-${Date.now()}`, name: "Org Alpha", slug: `org-alpha-${Date.now()}` },
    });
    orgA = orgAResult.id;

    const businessAResult = await db.business.create({
      data: {
        ownerId: ownerA.id,
        organizationId: orgA,
        name: "Alpha Business",
        slug: `alpha-${Date.now()}`,
      },
    });
    businessA = businessAResult.id;
    await db.businessSettings.create({ data: { businessId: businessA } });

    await db.member.create({
      data: { organizationId: orgA, userId: ownerA.id, role: "owner" },
    });

    const orgBResult = await db.organization.create({
      data: { id: `org-b-${Date.now()}`, name: "Org Beta", slug: `org-beta-${Date.now()}` },
    });
    orgB = orgBResult.id;

    const businessBResult = await db.business.create({
      data: {
        ownerId: ownerA.id,
        organizationId: orgB,
        name: "Beta Business",
        slug: `beta-${Date.now()}`,
      },
    });
    businessB = businessBResult.id;
    await db.businessSettings.create({ data: { businessId: businessB } });

    await db.member.create({
      data: { organizationId: orgB, userId: ownerA.id, role: "owner" },
    });

    // Create a client + quotation under each business
    const clientA = await db.client.create({
      data: { businessId: businessA, organizationId: orgA, name: "Client A1" },
    });
    await db.quotation.create({
      data: {
        businessId: businessA,
        organizationId: orgA,
        clientId: clientA.id,
        quoteNumber: "QT-ALPHA-1",
        title: "Alpha Quote",
        createdById: ownerA.id,
      },
    });

    const clientB = await db.client.create({
      data: { businessId: businessB, organizationId: orgB, name: "Client B1" },
    });
    await db.quotation.create({
      data: {
        businessId: businessB,
        organizationId: orgB,
        clientId: clientB.id,
        quoteNumber: "QT-BETA-1",
        title: "Beta Quote",
        createdById: ownerA.id,
      },
    });
  });

  it("returns only Alpha quotations when org A is active", async () => {
    setMockSession(buildSession(ownerA.id, orgA));

    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);

    const titles = body.data.items.map((q: any) => q.title); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(titles).toContain("Alpha Quote");
    expect(titles).not.toContain("Beta Quote");
  });

  it("returns only Beta quotations when org B is active", async () => {
    setMockSession(buildSession(ownerA.id, orgB));

    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);

    const titles = body.data.items.map((q: any) => q.title); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(titles).toContain("Beta Quote");
    expect(titles).not.toContain("Alpha Quote");
  });

  it("returns only Alpha clients when org A is active", async () => {
    setMockSession(buildSession(ownerA.id, orgA));

    const req = makeReq("GET", "http://localhost/api/clients");
    const res = await clientsRoute.GET(req as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.ok).toBe(true);

    const names = body.data.items.map((c: any) => c.name); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(names).toContain("Client A1");
    expect(names).not.toContain("Client B1");
  });

  it("auto-resolves org when no active organization but user owns a business", async () => {
    setMockSession(buildSession(ownerA.id, undefined));

    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(res.status).toBe(200);
  });

  it("returns 400 when no active organization and user has no business", async () => {
    const businessless = await db.user.create({
      data: { name: "No Business", email: `no-biz-${Date.now()}@test.test`, emailVerified: true },
    });
    setMockSession(buildSession(businessless.id, undefined));

    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(res.status).toBe(400);
  });

  it("returns 403 when user is not a member of the org", async () => {
    const outsider = await db.user.create({
      data: { name: "Outsider", email: `outsider-${Date.now()}@test.test`, emailVerified: true },
    });

    setMockSession(buildSession(outsider.id, orgA));

    const req = makeReq("GET", "http://localhost/api/quotations");
    const res = await quotationsRoute.GET(req as any); // eslint-disable-line @typescript-eslint/no-explicit-any
    expect(res.status).toBe(403);
  });
});
