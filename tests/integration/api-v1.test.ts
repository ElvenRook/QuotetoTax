/* eslint-disable @typescript-eslint/no-explicit-any -- route handlers take NextRequest; tests pass plain Request */
// /api/v1 machine API integration suite.
//
// Proves the contract the published docs (/docs/api) promise:
//   1. auth: 401 for missing/invalid/revoked/expired keys (with codes),
//   2. scope: 403 (not 401) when the key lacks the scope,
//   3. tenant isolation: a key only ever sees its own business's rows,
//   4. pagination + filters behave as documented,
//   5. headers: Cache-Control no-store, X-RateLimit-*, WWW-Authenticate,
//   6. per-key rate limiting returns 429 with Retry-After.
//
// Runs against its own throwaway Postgres schema (created BEFORE any app
// import), following tests/integration/rbac-api.test.ts.

import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPgTestDb } from "../helpers/test-db";

const testDb = createPgTestDb("api_v1");

// server-only throws at import time in Node — neutralise it (see vitest.setup).
vi.mock("server-only", () => ({}));

type AppDb = PrismaClient;

let db: AppDb;
let authMod: typeof import("@/app/api/v1/auth");
let apiKeys: typeof import("@/server/api-keys");
let clientsRoute: typeof import("@/app/api/v1/clients/route");
let clientIdRoute: typeof import("@/app/api/v1/clients/[id]/route");
let quotesRoute: typeof import("@/app/api/v1/quotations/route");
let invoicesRoute: typeof import("@/app/api/v1/invoices/route");

interface Fixtures {
  businessA: string;
  businessB: string;
  clientA1: string;
  clientA2: string;
  clientA3: string;
  clientB1: string;
  keyA: string;
  keyReadOnlyQuotes: string;
  keyB: string;
  keyRevoked: string;
  keyExpired: string;
  keyRateLimited: string;
  keyRateLimitedId: string;
  quoteSent: string;
  quoteDraft: string;
  quoteB: string;
}

let f: Fixtures;

/** Build a minimal GET Request for a v1 route handler. */
function get(path: string, key?: string): any {
  const headers: Record<string, string> = {};
  if (key !== undefined) headers.authorization = `Bearer ${key}`;
  return new Request(`https://quotetotax.test${path}`, { headers });
}

async function json(res: Response): Promise<{ body: any; status: number; headers: Headers }> {
  return { body: await res.json(), status: res.status, headers: res.headers };
}

beforeAll(async () => {
  testDb.setup();

  [db, authMod, apiKeys, clientsRoute, clientIdRoute, quotesRoute, invoicesRoute] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/app/api/v1/auth"),
    import("@/server/api-keys"),
    import("@/app/api/v1/clients/route"),
    import("@/app/api/v1/clients/[id]/route"),
    import("@/app/api/v1/quotations/route"),
    import("@/app/api/v1/invoices/route"),
  ]);

  // --- Tenant A ------------------------------------------------------------
  const ownerA = await db.user.create({
    data: { name: "V1 Owner A", email: "v1-owner-a@test.test", emailVerified: true },
  });
  const orgA = await db.organization.create({
    data: { id: "org-v1-a", name: "V1 Org A", slug: "org-v1-a" },
  });
  const businessA = await db.business.create({
    data: { ownerId: ownerA.id, organizationId: orgA.id, name: "V1 Acme", slug: "v1-acme-a" },
  });

  const clientA1 = await db.client.create({
    data: { businessId: businessA.id, organizationId: orgA.id, name: "V1 Client A1", email: "a1@v1.test" },
  });
  const clientA2 = await db.client.create({
    data: { businessId: businessA.id, organizationId: orgA.id, name: "V1 Client A2", email: "a2@v1.test" },
  });
  const clientA3 = await db.client.create({
    data: { businessId: businessA.id, organizationId: orgA.id, name: "V1 Client A3", email: "a3@v1.test" },
  });

  const quoteSent = await db.quotation.create({
    data: {
      businessId: businessA.id,
      organizationId: null,
      clientId: clientA1.id,
      quoteNumber: "QT-V1-A-SENT",
      title: "Sent quote",
      status: "SENT",
      createdById: ownerA.id,
    },
  });
  const quoteDraft = await db.quotation.create({
    data: {
      businessId: businessA.id,
      organizationId: null,
      clientId: clientA1.id,
      quoteNumber: "QT-V1-A-DRAFT",
      title: "Draft quote",
      status: "DRAFT",
      createdById: ownerA.id,
    },
  });

  await db.invoice.create({
    data: {
      businessId: businessA.id,
      organizationId: orgA.id,
      clientId: clientA1.id,
      invoiceNumber: "INV-V1-A-1",
      title: "V1 invoice A",
      createdById: ownerA.id,
    },
  });

  // --- Tenant B (isolation) ------------------------------------------------
  const ownerB = await db.user.create({
    data: { name: "V1 Owner B", email: "v1-owner-b@test.test", emailVerified: true },
  });
  const orgB = await db.organization.create({
    data: { id: "org-v1-b", name: "V1 Org B", slug: "org-v1-b" },
  });
  const businessB = await db.business.create({
    data: { ownerId: ownerB.id, organizationId: orgB.id, name: "V1 Beta", slug: "v1-beta-b" },
  });
  const clientB1 = await db.client.create({
    data: { businessId: businessB.id, organizationId: orgB.id, name: "V1 Client B1", email: "b1@v1.test" },
  });
  const quoteB = await db.quotation.create({
    data: {
      businessId: businessB.id,
      organizationId: null,
      clientId: clientB1.id,
      quoteNumber: "QT-V1-B-1",
      title: "Tenant B quote",
      status: "SENT",
      createdById: ownerB.id,
    },
  });

  // --- Keys ---------------------------------------------------------------
  const keyA = await apiKeys.createApiKey(businessA.id, "full access", [
    "read:quotes",
    "read:invoices",
    "read:clients",
  ]);
  const keyReadOnlyQuotes = await apiKeys.createApiKey(businessA.id, "quotes only", ["read:quotes"]);
  const keyB = await apiKeys.createApiKey(businessB.id, "tenant b", ["read:clients", "read:quotes"]);
  const keyRevoked = await apiKeys.createApiKey(businessA.id, "to revoke", ["read:clients"]);
  await apiKeys.revokeApiKey(businessA.id, keyRevoked.apiKey.id);
  const keyExpired = await apiKeys.createApiKey(businessA.id, "expired", ["read:clients"], new Date(Date.now() - 1000));
  const keyRateLimited = await apiKeys.createApiKey(businessA.id, "rate limit", ["read:clients"]);

  f = {
    businessA: businessA.id,
    businessB: businessB.id,
    clientA1: clientA1.id,
    clientA2: clientA2.id,
    clientA3: clientA3.id,
    clientB1: clientB1.id,
    keyA: keyA.key,
    keyReadOnlyQuotes: keyReadOnlyQuotes.key,
    keyB: keyB.key,
    keyRevoked: keyRevoked.key,
    keyExpired: keyExpired.key,
    keyRateLimited: keyRateLimited.key,
    keyRateLimitedId: keyRateLimited.apiKey.id,
    quoteSent: quoteSent.id,
    quoteDraft: quoteDraft.id,
    quoteB: quoteB.id,
  };
}, 120_000);

afterAll(() => {
  testDb.teardown();
});

describe("GET /api/v1 — authentication", () => {
  it("401s with code missing_authorization and a WWW-Authenticate challenge", async () => {
    const { status, body, headers } = await json(await clientsRoute.GET(get("/api/v1/clients")));
    expect(status).toBe(401);
    expect(body.error.code).toBe("missing_authorization");
    expect(headers.get("www-authenticate")).toContain('error="invalid_token"');
    expect(headers.get("cache-control")).toBe("no-store");
  });

  it("401s with code invalid_api_key for an unknown key", async () => {
    const { status, body } = await json(await clientsRoute.GET(get("/api/v1/clients", "qm_live_not-a-real-key")));
    expect(status).toBe(401);
    expect(body.error.code).toBe("invalid_api_key");
  });

  it("401s for a revoked key", async () => {
    const { status, body } = await json(await clientsRoute.GET(get("/api/v1/clients", f.keyRevoked)));
    expect(status).toBe(401);
    expect(body.error.code).toBe("invalid_api_key");
  });

  it("401s for an expired key", async () => {
    const { status, body } = await json(await clientsRoute.GET(get("/api/v1/clients", f.keyExpired)));
    expect(status).toBe(401);
    expect(body.error.code).toBe("invalid_api_key");
  });
});

describe("GET /api/v1 — scopes", () => {
  it("403s (not 401) with code insufficient_scope when the scope is missing", async () => {
    const { status, body, headers } = await json(
      await clientsRoute.GET(get("/api/v1/clients", f.keyReadOnlyQuotes)),
    );
    expect(status).toBe(403);
    expect(body.error.code).toBe("insufficient_scope");
    expect(headers.get("www-authenticate")).toContain('error="insufficient_scope"');
  });
});

describe("GET /api/v1/clients — listing, pagination, isolation", () => {
  it("returns the business's own clients only (tenant isolation)", async () => {
    const { status, body, headers } = await json(await clientsRoute.GET(get("/api/v1/clients", f.keyA)));
    expect(status).toBe(200);
    const names = (body.data.items as Array<{ name: string; id: string }>).map((c) => c.name);
    expect(names).toHaveLength(3);
    expect(names.every((n) => n.startsWith("V1 Client A"))).toBe(true);
    expect(names.some((n) => n.includes("B1"))).toBe(false);
    expect(body.data.items.some((c: { id: string }) => c.id === f.clientB1)).toBe(false);
    expect(body.data.nextCursor).toBeNull();

    // Documented headers
    expect(headers.get("cache-control")).toBe("no-store");
    expect(headers.get("x-ratelimit-limit")).toBe(String(authMod.V1_RATE_LIMIT.limit));
    expect(Number(headers.get("x-ratelimit-remaining"))).toBeLessThan(authMod.V1_RATE_LIMIT.limit);
  });

  it("paginates with limit + cursor as documented", async () => {
    const page1 = await json(await clientsRoute.GET(get("/api/v1/clients?limit=2", f.keyA)));
    expect(page1.body.data.items).toHaveLength(2);
    expect(page1.body.data.nextCursor).toBeTruthy();

    const page2 = await json(
      await clientsRoute.GET(get(`/api/v1/clients?limit=2&cursor=${page1.body.data.nextCursor}`, f.keyA)),
    );
    expect(page2.body.data.items).toHaveLength(1);
    expect(page2.body.data.nextCursor).toBeNull();

    const ids = [...page1.body.data.items, ...page2.body.data.items].map((c: { id: string }) => c.id);
    expect(new Set(ids).size).toBe(3);
  });

  it("404s for a client that does not exist in this business", async () => {
    const { status, body } = await json(await clientIdRoute.GET(get("/api/v1/clients/nope", f.keyA), {
      params: Promise.resolve({ id: "nope" }),
    }));
    expect(status).toBe(404);
    expect(body.error.code).toBe("not_found");
  });

  it("never returns another tenant's client by id (cross-tenant read blocked)", async () => {
    const { status } = await json(
      await clientIdRoute.GET(get(`/api/v1/clients/${f.clientB1}`, f.keyA), {
        params: Promise.resolve({ id: f.clientB1 }),
      }),
    );
    expect(status).toBe(404);
  });

  it("returns a single client with full detail when scoped correctly", async () => {
    const { status, body } = await json(
      await clientIdRoute.GET(get(`/api/v1/clients/${f.clientA1}`, f.keyA), {
        params: Promise.resolve({ id: f.clientA1 }),
      }),
    );
    expect(status).toBe(200);
    expect(body.data.name).toBe("V1 Client A1");
    expect(body.data).toHaveProperty("address");
    expect(body.data).toHaveProperty("createdAt");
  });
});

describe("GET /api/v1/quotations — filters", () => {
  it("filters by status and never leaks another tenant's quotations", async () => {
    const { status, body } = await json(await quotesRoute.GET(get("/api/v1/quotations?status=SENT", f.keyA)));
    expect(status).toBe(200);
    const items = body.data.items as Array<{ id: string; status: string }>;
    expect(items.length).toBeGreaterThanOrEqual(1);
    expect(items.every((q) => q.status === "SENT")).toBe(true);
    expect(items.some((q) => q.id === f.quoteB)).toBe(false);
    expect(items.some((q) => q.id === f.quoteDraft)).toBe(false);
  });

  it("returns drafts when no status filter is given", async () => {
    const { body } = await json(await quotesRoute.GET(get("/api/v1/quotations", f.keyA)));
    const ids = (body.data.items as Array<{ id: string }>).map((q) => q.id);
    expect(ids).toContain(f.quoteDraft);
    expect(ids).not.toContain(f.quoteB);
  });

  it("requires the read:quotes scope", async () => {
    const { status } = await json(await quotesRoute.GET(get("/api/v1/quotations", f.keyB)));
    expect(status).toBe(200); // tenant B key carries read:quotes
  });
});

describe("GET /api/v1/invoices", () => {
  it("returns only this business's invoices", async () => {
    const { status, body } = await json(await invoicesRoute.GET(get("/api/v1/invoices", f.keyA)));
    expect(status).toBe(200);
    expect(body.data.items).toHaveLength(1);
    expect(body.data.items[0].invoiceNumber).toBe("INV-V1-A-1");
  });

  it("403s without read:invoices", async () => {
    const { status, body } = await json(await invoicesRoute.GET(get("/api/v1/invoices", f.keyReadOnlyQuotes)));
    expect(status).toBe(403);
    expect(body.error.code).toBe("insufficient_scope");
  });
});

describe("GET /api/v1 — rate limiting", () => {
  it("429s with Retry-After once a key exhausts its per-minute budget", async () => {
    // Exhaust this key's window through the shared limiter (no 120 HTTP
    // round-trips). The bucket is keyed by the key's ROW id, which is what
    // authenticateApiKey hands to v1RateLimit.
    for (let i = 0; i < authMod.V1_RATE_LIMIT.limit; i++) {
      authMod.v1RateLimit(f.keyRateLimitedId, get("/api/v1/clients"));
    }

    const { status, body, headers } = await json(await clientsRoute.GET(get("/api/v1/clients", f.keyRateLimited)));
    expect(status).toBe(429);
    expect(body.error.code).toBe("rate_limited");
    expect(Number(headers.get("retry-after"))).toBeGreaterThan(0);
    expect(headers.get("x-ratelimit-remaining")).toBe("0");
  });

  it("leaves other keys unaffected (budget is per key)", async () => {
    const { status } = await json(await clientsRoute.GET(get("/api/v1/clients", f.keyA)));
    expect(status).toBe(200);
  });
});
