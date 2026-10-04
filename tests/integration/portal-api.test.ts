import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";
import { createPgTestDb } from "../helpers/test-db";

// PDF rendering and file storage are irrelevant to acceptance logic here:
// mock both so the sign flow stays hermetic (no react-pdf render, no disk I/O).
vi.mock("@/server/pdf", () => ({
  renderQuotePdf: vi.fn(async () => Buffer.from("%PDF-1.4 test")),
  renderSignedQuotePdf: vi.fn(async () => Buffer.from("%PDF-1.4 signed test")),
  renderInvoicePdf: vi.fn(async () => Buffer.from("%PDF-1.4 test")),
  renderCreditNotePdf: vi.fn(async () => Buffer.from("%PDF-1.4 test")),
  renderPurchaseOrderPdf: vi.fn(async () => Buffer.from("%PDF-1.4 test")),
  renderCertificatePdf: vi.fn(async () => Buffer.from("%PDF-1.4 test")),
}));
vi.mock("@/server/storage", () => ({
  getStorageDir: vi.fn(async () => "/tmp"),
  attachmentRelativePath: vi.fn(() => "b/q/file.bin"),
  saveAttachmentFile: vi.fn(async () => "b1/q1/signed.pdf"),
  readAttachmentFile: vi.fn(async () => Buffer.from("%PDF-1.4 test")),
  deleteAttachmentFile: vi.fn(async () => {}),
}));

const testDb = createPgTestDb("portal_api");
process.env.WEBHOOK_SECRET = "portal-api-test-webhook-secret";

let db: PrismaClient;
let clientAuth: typeof import("@/server/client-auth");
let portalQueries: typeof import("@/server/portal-queries");

// ---------------------------------------------------------------------------
// Seed data
// ---------------------------------------------------------------------------

interface Fixtures {
  businessA: string;
  businessB: string;
  clientA: string;
  clientB: string;
  quoteA: string;
  quoteB: string;
  invoiceA: string;
  invoiceB: string;
  eventA: string;
  eventB: string;
  quoteADraft: string;
}

let fixtures: Fixtures;

async function seedPortalFixtures(): Promise<Fixtures> {
  const ownerA = await db.user.create({
    data: { name: "Owner A", email: "portal-owner-a@test.local", emailVerified: true },
  });
  const ownerB = await db.user.create({
    data: { name: "Owner B", email: "portal-owner-b@test.local", emailVerified: true },
  });

  const orgA = await db.organization.create({
    data: { id: "portal-org-a", name: "Org A", slug: "portal-org-a" },
  });
  const orgB = await db.organization.create({
    data: { id: "portal-org-b", name: "Org B", slug: "portal-org-b" },
  });

  const businessA = await db.business.create({
    data: { ownerId: ownerA.id, organizationId: orgA.id, name: "Acme Plumbing", slug: "acme-plumbing-portal" },
  });
  const businessB = await db.business.create({
    data: { ownerId: ownerB.id, organizationId: orgB.id, name: "Beta Electrics", slug: "beta-electrics-portal" },
  });

  await db.businessSettings.create({ data: { businessId: businessA.id } });
  await db.businessSettings.create({ data: { businessId: businessB.id } });

  const clientA = await db.client.create({
    data: {
      businessId: businessA.id,
      organizationId: orgA.id,
      name: "Alice",
      email: "alice@portal.test",
      portalEnabled: true,
    },
  });
  const clientB = await db.client.create({
    data: {
      businessId: businessB.id,
      organizationId: orgB.id,
      name: "Bob",
      email: "bob@portal.test",
      portalEnabled: true,
    },
  });
  // Client without portal enabled
  await db.client.create({
    data: {
      businessId: businessA.id,
      organizationId: orgA.id,
      name: "Charlie",
      email: "charlie@portal.test",
      portalEnabled: false,
    },
  });

  // --- Quotations --------------------------------------------------------

  const quoteA = await db.quotation.create({
    data: {
      businessId: businessA.id,
      organizationId: orgA.id,
      clientId: clientA.id,
      quoteNumber: "QT-PORTAL-001",
      title: "Boiler repair",
      status: "SENT",
      grandTotalPence: 150000n,
      createdById: ownerA.id,
    },
  });

  const quoteADraft = await db.quotation.create({
    data: {
      businessId: businessA.id,
      organizationId: orgA.id,
      clientId: clientA.id,
      quoteNumber: "QT-PORTAL-002",
      title: "Draft quote",
      status: "DRAFT",
      createdById: ownerA.id,
    },
  });

  const quoteB = await db.quotation.create({
    data: {
      businessId: businessB.id,
      organizationId: orgB.id,
      clientId: clientB.id,
      quoteNumber: "QT-PORTAL-101",
      title: "Wiring upgrade",
      status: "ACCEPTED",
      grandTotalPence: 250000n,
      createdById: ownerB.id,
    },
  });

  // Cross-tenant quote (should NOT be visible to clientA)
  await db.quotation.create({
    data: {
      businessId: businessB.id,
      organizationId: orgB.id,
      clientId: clientB.id,
      quoteNumber: "QT-PORTAL-102",
      title: "Bob secret quote",
      status: "SENT",
      createdById: ownerB.id,
    },
  });

  // Line items
  await db.quotationLineItem.create({
    data: { quotationId: quoteA.id, category: "LABOUR", description: "Radiator fit", quantity: 2, unitCostPence: 50000n },
  });
  await db.quotationLineItem.create({
    data: { quotationId: quoteB.id, category: "MATERIAL", description: "Cable tray", quantity: 10 },
  });

  // --- Invoices ----------------------------------------------------------

  const invoiceA = await db.invoice.create({
    data: {
      businessId: businessA.id,
      organizationId: orgA.id,
      clientId: clientA.id,
      invoiceNumber: "INV-PORTAL-001",
      title: "Radiator install",
      type: "INVOICE",
      status: "SENT",
      grandTotalPence: 320000n,
      netSubtotalPence: 266667n,
      vatAmountPence: 53333n,
      createdById: ownerA.id,
    },
  });

  const invoiceB = await db.invoice.create({
    data: {
      businessId: businessB.id,
      organizationId: orgB.id,
      clientId: clientB.id,
      invoiceNumber: "INV-PORTAL-101",
      title: "Lighting retrofit",
      type: "INVOICE",
      status: "PARTIAL",
      grandTotalPence: 450000n,
      createdById: ownerB.id,
    },
  });

  await db.invoicePayment.create({
    data: {
      invoiceId: invoiceB.id,
      businessId: businessB.id,
      organizationId: orgB.id,
      amountPence: 150000n,
      recordedById: ownerB.id,
    },
  });

  // Line items
  await db.invoiceLineItem.create({
    data: { invoiceId: invoiceA.id, description: "Radiator unit", quantity: 1, unitCostPence: 266667n, totalPence: 266667n },
  });

  // --- Calendar events ---------------------------------------------------

  const eventA = await db.calendarEvent.create({
    data: {
      businessId: businessA.id,
      organizationId: orgA.id,
      title: "Site visit - Alice",
      date: new Date("2026-10-15T10:00:00.000Z"),
      endDate: new Date("2026-10-15T15:00:00.000Z"),
      status: "SCHEDULED",
      location: "123 Main St",
      quotationId: quoteA.id,
    },
  });

  const eventB = await db.calendarEvent.create({
    data: {
      businessId: businessB.id,
      organizationId: orgB.id,
      title: "Site visit - Bob",
      date: new Date("2026-10-20T09:00:00.000Z"),
      status: "SCHEDULED",
      location: "456 Oak Ave",
      quotationId: quoteB.id,
    },
  });

  return {
    businessA: businessA.id,
    businessB: businessB.id,
    clientA: clientA.id,
    clientB: clientB.id,
    quoteA: quoteA.id,
    quoteADraft: quoteADraft.id,
    quoteB: quoteB.id,
    invoiceA: invoiceA.id,
    invoiceB: invoiceB.id,
    eventA: eventA.id,
    eventB: eventB.id,
  };
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

beforeAll(async () => {
  testDb.setup();

  [db, clientAuth, portalQueries] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/server/client-auth"),
    import("@/server/portal-queries"),
  ]);

  fixtures = await seedPortalFixtures();
});

afterAll(async () => {
  await db?.$disconnect();
  testDb.teardown();
});

// ---------------------------------------------------------------------------
// Auth flow
// ---------------------------------------------------------------------------

describe("portal auth flow", () => {
  it("creates a magic link token for a portal-enabled client", async () => {
    const { token, expiresAt } = await clientAuth.createMagicLinkToken(
      fixtures.businessA,
      fixtures.clientA,
      "alice@portal.test",
    );
    expect(typeof token).toBe("string");
    expect(token.length).toBeGreaterThan(20);
    expect(expiresAt.getTime()).toBeGreaterThan(Date.now());
  });

  it("rejects token creation for a non-portal-enabled client", async () => {
    // Find charlie
    const charlie = await db.client.findFirst({ where: { email: "charlie@portal.test" } });
    await expect(
      clientAuth.createMagicLinkToken(fixtures.businessA, charlie!.id, "charlie@portal.test"),
    ).rejects.toMatchObject({ status: 403 });
  });

  it("rejects token creation for a client in another business", async () => {
    await expect(
      clientAuth.createMagicLinkToken(fixtures.businessB, fixtures.clientA, "alice@portal.test"),
    ).rejects.toMatchObject({ status: 404 });
  });

  it("verifies a valid token and returns client context", async () => {
    const { token } = await clientAuth.createMagicLinkToken(
      fixtures.businessA,
      fixtures.clientA,
      "alice@portal.test",
    );
    const ctx = await clientAuth.verifyMagicLinkToken(token);
    expect(ctx.clientId).toBe(fixtures.clientA);
    expect(ctx.businessId).toBe(fixtures.businessA);
  });

  it("rejects a reused (single-use) token", async () => {
    const { token } = await clientAuth.createMagicLinkToken(
      fixtures.businessA,
      fixtures.clientA,
      "alice@portal.test",
    );
    await clientAuth.verifyMagicLinkToken(token); // first use — succeeds
    await expect(clientAuth.verifyMagicLinkToken(token)).rejects.toMatchObject({ status: 401 });
  });

  it("creates and validates a portal session", async () => {
    const session = await clientAuth.createPortalSession(fixtures.clientA, "127.0.0.1", "TestAgent");
    expect(typeof session.token).toBe("string");
    expect(session.expiresAt.getTime()).toBeGreaterThan(Date.now());

    const ctx = await clientAuth.validatePortalSession(session.token);
    expect(ctx).toEqual({
      clientId: fixtures.clientA,
      businessId: fixtures.businessA,
      organizationId: expect.any(String),
    });
  });

  it("returns null for a non-existent session token", async () => {
    expect(await clientAuth.validatePortalSession("no-such-token")).toBeNull();
  });

  it("destroys a session", async () => {
    const session = await clientAuth.createPortalSession(fixtures.clientA, "127.0.0.1", "TestAgent");
    await clientAuth.destroyPortalSession(session.token);
    expect(await clientAuth.validatePortalSession(session.token)).toBeNull();
  });

  it("destroys all sessions for a client", async () => {
    await clientAuth.createPortalSession(fixtures.clientA, "127.0.0.1", "TestAgent");
    await clientAuth.createPortalSession(fixtures.clientA, "127.0.0.1", "TestAgent");
    await clientAuth.destroyAllClientSessions(fixtures.clientA);
    // After destroying all, there should be no valid sessions
    // (validatePortalSession doesn't list all, so we just check token count)
    const count = await db.clientSession.count({ where: { clientId: fixtures.clientA } });
    expect(count).toBe(0);
  });

  it("extracts the portal token from a cookie header string", () => {
    expect(clientAuth.extractPortalToken("qtt.portal-session=abc123; other=val")).toBe("abc123");
    expect(clientAuth.extractPortalToken(null)).toBeNull();
    expect(clientAuth.extractPortalToken("other=val")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// Portal queries — tenant isolation
// ---------------------------------------------------------------------------

describe("portal queries", () => {
  describe("getPortalDashboard", () => {
    it("returns dashboard data scoped to the correct client", async () => {
      const data = await portalQueries.getPortalDashboard(fixtures.clientA, fixtures.businessA);
      expect(data.client.name).toBe("Alice");
      expect(data.activeQuotes).toHaveLength(1);
      expect(data.activeQuotes[0].quoteNumber).toBe("QT-PORTAL-001");
    });

    it("does not return data from another client", async () => {
      const data = await portalQueries.getPortalDashboard(fixtures.clientA, fixtures.businessA);
      expect(data.activeQuotes.every((q) => q.quoteNumber !== "QT-PORTAL-101")).toBe(true);
    });
  });

  describe("getPortalQuotations", () => {
    it("returns non-draft quotations for the scoped client", async () => {
      const quotes = await portalQueries.getPortalQuotations(fixtures.clientA, fixtures.businessA);
      expect(quotes).toHaveLength(1);
      expect(quotes[0].quoteNumber).toBe("QT-PORTAL-001");
      expect(quotes[0].status).toBe("SENT");
    });

    it("excludes draft quotations", async () => {
      const quotes = await portalQueries.getPortalQuotations(fixtures.clientA, fixtures.businessA);
      expect(quotes.every((q) => q.status !== "DRAFT")).toBe(true);
    });

    it("does not return quotes from another business", async () => {
      const quotes = await portalQueries.getPortalQuotations(fixtures.clientA, fixtures.businessA);
      expect(quotes.every((q) => q.quoteNumber !== "QT-PORTAL-101")).toBe(true);
    });

    it("returns the other client's quotes when queried with their scope", async () => {
      const quotes = await portalQueries.getPortalQuotations(fixtures.clientB, fixtures.businessB);
      expect(quotes.some((q) => q.quoteNumber === "QT-PORTAL-101")).toBe(true);
    });
  });

  describe("getPortalQuotationDetail", () => {
    it("returns full quotation detail for the scoped client", async () => {
      const detail = await portalQueries.getPortalQuotationDetail(
        fixtures.clientA,
        fixtures.businessA,
        fixtures.quoteA,
      );
      expect(detail).not.toBeNull();
      expect(detail!.title).toBe("Boiler repair");
      expect(detail!.lineItems).toHaveLength(1);
      expect(detail!.lineItems[0].description).toBe("Radiator fit");
    });

    it("throws when requesting another client's quotation", async () => {
      await expect(
        portalQueries.getPortalQuotationDetail(
          fixtures.clientA,
          fixtures.businessA,
          fixtures.quoteB,
        ),
      ).rejects.toThrow("Quotation not found");
    });
  });

  describe("getPortalInvoices", () => {
    it("returns non-draft, non-void invoices for the scoped client", async () => {
      const invoices = await portalQueries.getPortalInvoices(fixtures.clientA, fixtures.businessA);
      expect(invoices).toHaveLength(1);
      expect(invoices[0].invoiceNumber).toBe("INV-PORTAL-001");
    });

    it("does not return invoices from another business", async () => {
      const invoices = await portalQueries.getPortalInvoices(fixtures.clientA, fixtures.businessA);
      expect(invoices.every((i) => i.invoiceNumber !== "INV-PORTAL-101")).toBe(true);
    });
  });

  describe("getPortalInvoiceDetail", () => {
    it("returns full invoice detail for the scoped client", async () => {
      const detail = await portalQueries.getPortalInvoiceDetail(
        fixtures.clientA,
        fixtures.businessA,
        fixtures.invoiceA,
      );
      expect(detail).not.toBeNull();
      expect(detail!.title).toBe("Radiator install");
      expect(detail!.lineItems).toHaveLength(1);
      expect(detail!.grandTotalPence).toBe(320000);
    });

    it("throws when requesting another client's invoice", async () => {
      await expect(
        portalQueries.getPortalInvoiceDetail(
          fixtures.clientA,
          fixtures.businessA,
          fixtures.invoiceB,
        ),
      ).rejects.toThrow("Invoice not found");
    });

    it("reports correct paid/outstanding amounts", async () => {
      const detail = await portalQueries.getPortalInvoiceDetail(
        fixtures.clientB,
        fixtures.businessB,
        fixtures.invoiceB,
      );
      expect(detail).not.toBeNull();
      expect(detail!.paidPence).toBe(150000);
      expect(detail!.outstandingPence).toBe(300000);
    });
  });

  describe("getPortalJobs", () => {
    it("returns calendar events for the scoped client", async () => {
      const jobs = await portalQueries.getPortalJobs(fixtures.clientA, fixtures.businessA);
      expect(jobs.some((j) => j.title === "Site visit - Alice")).toBe(true);
    });

    it("does not return events from another business", async () => {
      const jobs = await portalQueries.getPortalJobs(fixtures.clientA, fixtures.businessA);
      expect(jobs.every((j) => j.title !== "Site visit - Bob")).toBe(true);
    });
  });
});

// ---------------------------------------------------------------------------
// Full end-to-end flow
// ---------------------------------------------------------------------------

describe("portal end-to-end: request-link → verify → access data → signout", () => {
  it("full auth flow with session-scoped data access", async () => {
    // 1. Create a magic link token
    const { token: magicToken } = await clientAuth.createMagicLinkToken(
      fixtures.businessA,
      fixtures.clientA,
      "alice@portal.test",
    );

    // 2. Verify the magic link and create a session
    const ctx = await clientAuth.verifyMagicLinkToken(magicToken);
    expect(ctx.clientId).toBe(fixtures.clientA);

    const session = await clientAuth.createPortalSession(ctx.clientId, "127.0.0.1", "E2E-Agent");
    expect(typeof session.token).toBe("string");

    // 3. Validate the session
    const sessionCtx = await clientAuth.validatePortalSession(session.token);
    expect(sessionCtx).not.toBeNull();
    expect(sessionCtx!.clientId).toBe(fixtures.clientA);
    expect(sessionCtx!.businessId).toBe(fixtures.businessA);

    // 4. Use the session context to query data
    const quotes = await portalQueries.getPortalQuotations(sessionCtx!.clientId, sessionCtx!.businessId);
    expect(quotes.length).toBeGreaterThanOrEqual(1);
    expect(quotes[0].quoteNumber).toBe("QT-PORTAL-001");

    const invoices = await portalQueries.getPortalInvoices(sessionCtx!.clientId, sessionCtx!.businessId);
    expect(invoices.length).toBeGreaterThanOrEqual(1);
    expect(invoices[0].invoiceNumber).toBe("INV-PORTAL-001");

    const jobs = await portalQueries.getPortalJobs(sessionCtx!.clientId, sessionCtx!.businessId);
    expect(jobs.length).toBeGreaterThanOrEqual(1);
    expect(jobs[0].title).toBe("Site visit - Alice");

    const dashboard = await portalQueries.getPortalDashboard(sessionCtx!.clientId, sessionCtx!.businessId);
    expect(dashboard.client.name).toBe("Alice");
    expect(dashboard.activeQuotes.length).toBeGreaterThanOrEqual(1);

    // 5. Sign out — destroy the session
    await clientAuth.destroyPortalSession(session.token);
    expect(await clientAuth.validatePortalSession(session.token)).toBeNull();
  });

  it("client B cannot access client A's data", async () => {
    // Authenticate as client B
    const { token: magicB } = await clientAuth.createMagicLinkToken(
      fixtures.businessB,
      fixtures.clientB,
      "bob@portal.test",
    );
    const ctxB = await clientAuth.verifyMagicLinkToken(magicB);
    await clientAuth.createPortalSession(ctxB.clientId, "127.0.0.1", "E2E-Agent");

    // Client B should see their own data
    const quotesB = await portalQueries.getPortalQuotations(ctxB.clientId, ctxB.businessId);
    expect(quotesB.some((q) => q.quoteNumber === "QT-PORTAL-101")).toBe(true);
    expect(quotesB.every((q) => q.quoteNumber !== "QT-PORTAL-001")).toBe(true);

    // Client B should NOT see client A's invoice
    await expect(
      portalQueries.getPortalInvoiceDetail(ctxB.clientId, ctxB.businessId, fixtures.invoiceA),
    ).rejects.toThrow("Invoice not found");

    // Client B should NOT see client A's quote
    await expect(
      portalQueries.getPortalQuotationDetail(ctxB.clientId, ctxB.businessId, fixtures.quoteA),
    ).rejects.toThrow("Quotation not found");
  });
});

// ---------------------------------------------------------------------------
// Edge cases
// ---------------------------------------------------------------------------

describe("portal edge cases", () => {
  it("rejects token verification for an expired token", async () => {
    // Create a token, then manually expire it by backdating
    const { token } = await clientAuth.createMagicLinkToken(
      fixtures.businessA,
      fixtures.clientA,
      "alice@portal.test",
    );

    // Expire it by updating the record directly
    await db.clientPortalToken.updateMany({
      where: { token },
      data: { expiresAt: new Date(Date.now() - 60_000) },
    });

    await expect(clientAuth.verifyMagicLinkToken(token)).rejects.toMatchObject({ status: 401 });
  });

  it("returns null for a validated session whose client has been portal-disabled", async () => {
    const session = await clientAuth.createPortalSession(fixtures.clientA, "127.0.0.1", "TestAgent");

    // Disable portal for clientA
    await db.client.update({
      where: { id: fixtures.clientA },
      data: { portalEnabled: false },
    });

    const ctx = await clientAuth.validatePortalSession(session.token);
    expect(ctx).toBeNull();

    // Re-enable for other tests
    await db.client.update({
      where: { id: fixtures.clientA },
      data: { portalEnabled: true },
    });
  });

  it("getPortalDashboard throws when client is not found", async () => {
    await expect(
      portalQueries.getPortalDashboard("non-existent-client", fixtures.businessA),
    ).rejects.toThrow("Client not found");
  });
});

// ---------------------------------------------------------------------------
// Customer acceptance — portal session context (Phase B)
// ---------------------------------------------------------------------------

describe("portal quotation acceptance", () => {
  let sharesAccept: typeof import("@/server/shares-accept");
  let reminders: typeof import("@/server/reminders");

  const portalCtxA = {
    clientId: "",
    businessId: "",
    organizationId: "portal-org-a",
  };

  beforeAll(async () => {
    [sharesAccept, reminders] = await Promise.all([
      import("@/server/shares-accept"),
      import("@/server/reminders"),
    ]);
    portalCtxA.clientId = fixtures.clientA;
    portalCtxA.businessId = fixtures.businessA;
  });

  async function createSentQuote(quoteNumber: string): Promise<string> {
    const q = await db.quotation.create({
      data: {
        businessId: fixtures.businessA,
        organizationId: "portal-org-a",
        clientId: fixtures.clientA,
        quoteNumber,
        title: "Portal acceptance test",
        status: "SENT",
        sentAt: new Date(Date.now() - 86_400_000),
        grandTotalPence: 100000n,
        createdById: (await db.business.findFirstOrThrow({ where: { id: fixtures.businessA } })).ownerId,
      },
    });
    return q.id;
  }

  it("signs a SENT quotation from the portal session (full acceptance side effects)", async () => {
    const quoteId = await createSentQuote("QT-PORTAL-ACCEPT-1");

    const result = await sharesAccept.portalSignQuote(portalCtxA, quoteId, {
      name: "Alice Carter",
      signatureDataUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUg==",
      ipAddress: "203.0.113.9",
      userAgent: "vitest",
      earlyStartConsent: true,
    });

    expect(result.status).toBe("ACCEPTED");
    expect(result.acceptedByName).toBe("Alice Carter");
    expect(result.signedPdfPath).toBe("b1/q1/signed.pdf");

    const after = await db.quotation.findUniqueOrThrow({ where: { id: quoteId } });
    expect(after.status).toBe("ACCEPTED");
    expect(after.customerAcceptedAt).toBeInstanceOf(Date);
    expect(after.customerAcceptedByName).toBe("Alice Carter");
    expect(after.acceptedAt).toBeInstanceOf(Date); // lifecycle parity with owner path
    expect(after.signedPdfPath).toBe("b1/q1/signed.pdf");
    expect(after.acceptanceToken).toBeNull(); // portal has no share token
    expect(after.earlyStartConsent).toBe(true);
    expect(after.earlyStartConsentIp).toBe("203.0.113.9");
    expect(after.earlyStartConsentAt).toBeInstanceOf(Date);
  });

  it("404s when signing a quotation that belongs to another client", async () => {
    const foreignQuote = await db.quotation.create({
      data: {
        businessId: fixtures.businessB,
        organizationId: "portal-org-b",
        clientId: fixtures.clientB,
        quoteNumber: "QT-PORTAL-FOREIGN",
        title: "Not yours",
        status: "SENT",
        createdById: (await db.business.findFirstOrThrow({ where: { id: fixtures.businessB } })).ownerId,
      },
    });

    await expect(
      sharesAccept.portalSignQuote(portalCtxA, foreignQuote.id, {
        name: "Alice",
        signatureDataUrl: "data:image/png;base64,AAAA",
      }),
    ).rejects.toThrow("Quotation not found");
  });

  it("409s on double acceptance", async () => {
    const quoteId = await createSentQuote("QT-PORTAL-ACCEPT-2");

    await sharesAccept.portalSignQuote(portalCtxA, quoteId, {
      name: "Alice Carter",
      signatureDataUrl: "data:image/png;base64,AAAA",
    });

    await expect(
      sharesAccept.portalSignQuote(portalCtxA, quoteId, {
        name: "Alice Carter",
        signatureDataUrl: "data:image/png;base64,AAAA",
      }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it("declines from the portal with GDPR retention stamp and cancels follow-ups", async () => {
    const quoteId = await createSentQuote("QT-PORTAL-DECLINE-1");

    await reminders.scheduleFollowUpsForQuotation(fixtures.businessA, quoteId);
    expect(
      await db.reminderSchedule.count({ where: { quotationId: quoteId, status: "ACTIVE" } }),
    ).toBeGreaterThan(0);

    const result = await sharesAccept.portalDeclineQuote(portalCtxA, quoteId, {
      name: "Alice",
      reason: "Out of budget",
      ipAddress: "203.0.113.9",
      userAgent: "vitest",
    });
    expect(result.status).toBe("REJECTED");

    const after = await db.quotation.findUniqueOrThrow({ where: { id: quoteId } });
    expect(after.status).toBe("REJECTED");
    expect(after.customerDeclinedAt).toBeInstanceOf(Date);
    expect(after.customerDeclineReason).toBe("Out of budget");
    expect(after.rejectedAt).toBeInstanceOf(Date);
    expect(after.retainedUntil).toBeInstanceOf(Date);

    // Follow-up cancellation is fire-and-forget — poll briefly for it.
    let active = -1;
    for (let i = 0; i < 40; i++) {
      active = await db.reminderSchedule.count({ where: { quotationId: quoteId, status: "ACTIVE" } });
      if (active === 0) break;
      await new Promise((r) => setTimeout(r, 50));
    }
    expect(active).toBe(0);
    expect(
      await db.reminderSchedule.count({ where: { quotationId: quoteId, status: "CANCELLED" } }),
    ).toBeGreaterThan(0);
  });

  it("409s when declining after acceptance", async () => {
    const quoteId = await createSentQuote("QT-PORTAL-DECLINE-2");

    await sharesAccept.portalSignQuote(portalCtxA, quoteId, {
      name: "Alice",
      signatureDataUrl: "data:image/png;base64,AAAA",
    });

    await expect(sharesAccept.portalDeclineQuote(portalCtxA, quoteId, { reason: "no" })).rejects.toMatchObject({
      status: 409,
    });
  });
});

// ---------------------------------------------------------------------------
// Customer acceptance — share-link path regression (refactored shared core)
// ---------------------------------------------------------------------------

describe("share-link quotation acceptance (regression)", () => {
  let shares: typeof import("@/server/shares");

  beforeAll(async () => {
    shares = await import("@/server/shares");
  });

  it("declines via share link: lifecycle stamps, retention and link audit fields", async () => {
    const ownerA = await db.business.findFirstOrThrow({ where: { id: fixtures.businessA } });
    const q = await db.quotation.create({
      data: {
        businessId: fixtures.businessA,
        organizationId: "portal-org-a",
        clientId: fixtures.clientA,
        quoteNumber: "QT-PORTAL-SHARE-1",
        title: "Share decline test",
        status: "SENT",
        createdById: ownerA.ownerId,
      },
    });

    const { token } = await shares.createShareLink(fixtures.businessA, { quotationId: q.id });
    const result = await shares.declineQuote(token, {
      name: "Alice",
      reason: "Too expensive",
      ipAddress: "203.0.113.9",
      userAgent: "vitest",
    });
    expect(result.status).toBe("REJECTED");

    const after = await db.quotation.findUniqueOrThrow({ where: { id: q.id } });
    expect(after.status).toBe("REJECTED");
    expect(after.customerDeclinedAt).toBeInstanceOf(Date);
    expect(after.rejectedAt).toBeInstanceOf(Date);
    expect(after.retainedUntil).toBeInstanceOf(Date);

    const link = await db.shareLink.findFirstOrThrow({ where: { quotationId: q.id } });
    expect(link.declinedAt).toBeInstanceOf(Date);
    expect(link.acceptedByName).toBe("Alice");
    expect(link.acceptedByIp).toBe("203.0.113.9");
  });

  it("signs via share link: stamps the share token, link and quote columns", async () => {
    const ownerA = await db.business.findFirstOrThrow({ where: { id: fixtures.businessA } });
    const q = await db.quotation.create({
      data: {
        businessId: fixtures.businessA,
        organizationId: "portal-org-a",
        clientId: fixtures.clientA,
        quoteNumber: "QT-PORTAL-SHARE-2",
        title: "Share sign test",
        status: "SENT",
        createdById: ownerA.ownerId,
      },
    });

    const { token } = await shares.createShareLink(fixtures.businessA, { quotationId: q.id });
    const result = await shares.signQuote(token, {
      name: "Alice Signature",
      signatureDataUrl: "data:image/png;base64,AAAA",
      ipAddress: "203.0.113.9",
      userAgent: "vitest",
    });
    expect(result.status).toBe("ACCEPTED");
    expect(result.signedPdfPath).toBe("b1/q1/signed.pdf");

    const after = await db.quotation.findUniqueOrThrow({ where: { id: q.id } });
    expect(after.status).toBe("ACCEPTED");
    expect(after.acceptanceToken).toBe(token);
    expect(after.customerAcceptedByName).toBe("Alice Signature");
    expect(after.signedPdfPath).toBe("b1/q1/signed.pdf");

    const link = await db.shareLink.findFirstOrThrow({ where: { quotationId: q.id } });
    expect(link.acceptedByName).toBe("Alice Signature");
    expect(link.signedPdfPath).toBe("b1/q1/signed.pdf");
  });
});
