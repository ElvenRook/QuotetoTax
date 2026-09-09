// Tenant-isolation integration suite.
//
// Every domain table carries a businessId derived from the authenticated
// owner; this suite proves the boundary holds: one tenant can NEVER read or
// write another tenant's data. It runs against a throwaway SQLite database in
// the OS temp dir (DATABASE_URL + WEBHOOK_SECRET are overridden BEFORE any
// app module is imported — the module graph is only loaded via dynamic
// imports below).

import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { PrismaClient } from "@prisma/client";
import type { IsolationFixtures } from "./helpers/seed";

const DB_PATH = path.join(os.tmpdir(), `qm-isolation-${process.pid}.db`);

process.env.DATABASE_URL = `file:${DB_PATH.replace(/\\/g, "/")}`;
process.env.WEBHOOK_SECRET = "isolation-test-webhook-secret";

type AppDb = PrismaClient;
type Module<T> = T;

let db: AppDb;
let businesses: Module<typeof import("@/server/businesses")>;
let clients: Module<typeof import("@/server/clients")>;
let quotations: Module<typeof import("@/server/quotations")>;
let invoices: Module<typeof import("@/server/invoices")>;
let calendar: Module<typeof import("@/server/calendar")>;
let email: Module<typeof import("@/server/email")>;
let pdf: Module<typeof import("@/server/pdf")>;
let seed: Module<typeof import("./helpers/seed")>;
let fixtures: IsolationFixtures;

async function rejectsWith(p: Promise<unknown>, status: number): Promise<void> {
  await expect(p).rejects.toMatchObject({ status });
}

beforeAll(async () => {
  execSync("npx prisma db push --skip-generate --accept-data-loss", {
    cwd: process.cwd(),
    env: process.env,
    stdio: "pipe",
  });

  [
    db,
    businesses,
    clients,
    quotations,
    invoices,
    calendar,
    email,
    pdf,
    seed,
  ] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/server/businesses"),
    import("@/server/clients"),
    import("@/server/quotations"),
    import("@/server/invoices"),
    import("@/server/calendar"),
    import("@/server/email"),
    import("@/server/pdf"),
    import("./helpers/seed"),
  ]);

  fixtures = await seed.seedIsolationFixtures();
}, 60_000);

afterAll(async () => {
  await db?.$disconnect();
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    fs.rmSync(`${DB_PATH}${suffix}`, { force: true });
  }
});

describe("tenant isolation: reads", () => {
  it("rejects every cross-tenant read by ID with 404", async () => {
    await rejectsWith(clients.getClientForOwner(fixtures.businessA, fixtures.clientB), 404);
    await rejectsWith(clients.getClientForOwnerWithStats(fixtures.businessA, fixtures.clientB), 404);
    await rejectsWith(quotations.getQuoteForOwner(fixtures.ownerA, fixtures.businessA, fixtures.quoteB), 404);
    await rejectsWith(invoices.getInvoiceForOwner(fixtures.ownerA, fixtures.businessA, fixtures.invoiceB), 404);
    await rejectsWith(quotations.listRevisionSnapshots(fixtures.ownerA, fixtures.businessA, fixtures.quoteB), 404);
    await rejectsWith(invoices.listInvoiceRevisions(fixtures.businessA, fixtures.invoiceB), 404);
    await rejectsWith(invoices.computeInvoiceInterest(fixtures.businessA, fixtures.invoiceB), 404);
    await rejectsWith(pdf.renderQuotePdf(fixtures.ownerA, fixtures.businessA, fixtures.quoteB), 404);
    await rejectsWith(pdf.renderInvoicePdf(fixtures.ownerA, fixtures.businessA, fixtures.invoiceB), 404);
    await rejectsWith(invoices.exportClientData(fixtures.ownerA, fixtures.businessA, fixtures.clientB), 404);
  });

  it("mirrors the boundary in the other direction", async () => {
    await rejectsWith(clients.getClientForOwner(fixtures.businessB, fixtures.clientA), 404);
    await rejectsWith(quotations.getQuoteForOwner(fixtures.ownerB, fixtures.businessB, fixtures.quoteA), 404);
    await rejectsWith(invoices.getInvoiceForOwner(fixtures.ownerB, fixtures.businessB, fixtures.invoiceA), 404);
  });
});

describe("tenant isolation: writes", () => {
  it("rejects cross-tenant client mutations and leaves rows untouched", async () => {
    await rejectsWith(clients.updateClient(fixtures.businessA, fixtures.clientB, { name: "hacked" }), 404);
    await rejectsWith(clients.softDeleteClient(fixtures.businessA, fixtures.clientB), 404);

    const after = await clients.getClientForOwner(fixtures.businessB, fixtures.clientB);
    expect(after.name).toBe("Client B");
    expect(after.deletedAt).toBeNull();
  });

  it("rejects cross-tenant quotation mutations and leaves rows untouched", async () => {
    await rejectsWith(quotations.updateQuote(fixtures.businessA, fixtures.quoteB, { title: "hacked" }, undefined, fixtures.ownerA), 404);
    await rejectsWith(quotations.setQuoteStatus(fixtures.businessA, fixtures.quoteB, "ACCEPTED", fixtures.ownerA), 404);
    await rejectsWith(quotations.markQuoteAiReviewed(fixtures.businessA, fixtures.quoteB, fixtures.ownerA), 404);
    await rejectsWith(quotations.duplicateQuote(fixtures.ownerA, fixtures.quoteB), 404);

    const after = await quotations.getQuoteForOwner(fixtures.ownerB, fixtures.businessB, fixtures.quoteB);
    expect(after.title).toBe("Quote B");
    expect(after.status).toBe("DRAFT");
  });

  it("rejects cross-tenant invoice mutations and leaves rows untouched", async () => {
    await rejectsWith(invoices.updateInvoice(fixtures.businessA, fixtures.invoiceB, { title: "hacked" }, fixtures.ownerA), 404);
    await rejectsWith(
      invoices.setInvoiceStatus(fixtures.businessA, fixtures.invoiceB, "PAID", fixtures.ownerA, { issuedAt: "2026-01-01" }),
      404,
    );
    await rejectsWith(invoices.markInvoiceAiReviewed(fixtures.businessA, fixtures.invoiceB, fixtures.ownerA), 404);
    await rejectsWith(
      invoices.recordInvoicePayment(fixtures.businessA, fixtures.invoiceB, fixtures.ownerA, { amountPence: 500 }),
      404,
    );
    await rejectsWith(invoices.deleteInvoicePayment(fixtures.businessA, fixtures.invoiceB, fixtures.paymentB, fixtures.ownerA), 404);

    const after = await invoices.getInvoiceForOwner(fixtures.ownerB, fixtures.businessB, fixtures.invoiceB);
    expect(after.title).toBe("Invoice B");
    expect(after.status).toBe("DRAFT");
  });

  it("rejects cross-tenant calendar mutations and leaves rows untouched", async () => {
    await rejectsWith(calendar.updateCalendarEvent(fixtures.ownerA, fixtures.businessB, fixtures.eventB, { title: "hacked" }), 404);
    await rejectsWith(calendar.deleteCalendarEvent(fixtures.ownerA, fixtures.businessB, fixtures.eventB), 404);

    const events = await calendar.listCalendarItems(fixtures.ownerB, fixtures.businessB, "2026-09-01", "2026-09-30");
    expect(events.some((e) => e.kind === "event" && e.id === fixtures.eventB)).toBe(true);
  });

  it("rejects cross-tenant email sends (before any SMTP work)", async () => {
    await rejectsWith(email.sendQuoteEmail(fixtures.ownerA, fixtures.businessA, fixtures.quoteB, {}), 404);
    await rejectsWith(email.sendInvoiceEmail(fixtures.ownerA, fixtures.businessA, fixtures.invoiceB, {}), 404);
  });

  it("scopes GDPR erasure to the owning tenant", async () => {
    await rejectsWith(invoices.redactClientData(fixtures.ownerA, fixtures.businessA, fixtures.clientB), 404);

    const after = await clients.getClientForOwner(fixtures.businessB, fixtures.clientB);
    expect(after.email).toBe("client-b@isolation.test");
    expect(after.deletedAt).toBeNull();
  });

  it("never lets business settings edits touch the other tenant", async () => {
    await businesses.updateBusinessSettings(fixtures.ownerA, { paymentTerms: "A hacked terms" });

    const settingsB = await db.businessSettings.findUnique({
      where: { businessId: fixtures.businessB },
    });
    expect(settingsB?.paymentTerms).toBe("B-only terms");
  });
});

describe("tenant isolation: lists", () => {
  it("never includes the other tenant's rows", async () => {
    const clientList = await clients.listClients(fixtures.businessA);
    expect(clientList.items.map((c) => c.id)).toEqual([fixtures.clientA]);

    const quoteList = await quotations.listQuotations(fixtures.ownerA);
    expect(quoteList.items.map((q) => q.id)).toEqual([fixtures.quoteA]);

    const invoiceList = await invoices.listInvoices(fixtures.ownerA);
    expect(invoiceList.items.map((i) => i.id)).toEqual([fixtures.invoiceA]);

    const events = await calendar.listCalendarItems(fixtures.ownerA, fixtures.businessA, "2026-01-01", "2026-12-31");
    expect(events.filter((e) => e.kind === "event").map((e) => e.id)).toEqual([fixtures.eventA]);
  });
});

describe("tenant isolation: creates", () => {
  it("always stamps the caller's own businessId", async () => {
    const client = await clients.createClient(fixtures.businessA, fixtures.orgA, { name: "New A client" });
    expect(client.businessId).toBe(fixtures.businessA);

    const quote = await quotations.createQuoteDraft(fixtures.ownerA, {});
    expect(quote.businessId).toBe(fixtures.businessA);

    const event = await calendar.createCalendarEvent(fixtures.ownerA, fixtures.businessA, { title: "New A event", date: "2026-11-01" });
    expect(event.businessId).toBe(fixtures.businessA);
  });

  it("dedupes CSV imports only against the caller's own tenant", async () => {
    const existingA = await clients.clientEmailsForBusiness(fixtures.businessA);
    expect(existingA.has("client-a@isolation.test")).toBe(true);
    // Business A must never see business B's email in its dedupe set.
    expect(existingA.has("client-b@isolation.test")).toBe(false);

    const result = await clients.importClients(
      fixtures.businessA,
      fixtures.businessA,
      [
        { name: "New A import", email: "client-b@isolation.test" },
        { name: "Dup A import", email: "client-a@isolation.test" },
        { name: "Fresh A import", email: "fresh-a@isolation.test" },
      ],
      existingA,
    );

    expect(result).toEqual({ imported: 2, skippedExisting: 1, skippedInFile: 0 });

    const rows = await db.client.findMany({
      where: { businessId: fixtures.businessA, name: { in: ["New A import", "Fresh A import"] } },
    });
    expect(rows).toHaveLength(2);
    expect(rows.every((r) => r.businessId === fixtures.businessA)).toBe(true);

    // Business B's original row is untouched (email collisions don't cross tenants).
    const b = await db.client.findUnique({ where: { id: fixtures.clientB } });
    expect(b?.email).toBe("client-b@isolation.test");
  });

  it("keeps custom client fields and their values inside one tenant", async () => {
    const fieldA = await clients.createCustomField(fixtures.businessA, "Facebook page", "LINK");
    expect(fieldA.businessId).toBe(fixtures.businessA);

    // Business B never sees A's fields, and can't delete them.
    const fieldsB = await clients.listCustomFields(fixtures.businessB);
    expect(fieldsB).toEqual([]);
    await rejectsWith(clients.deleteCustomField(fixtures.businessB, fieldA.id), 404);

    // Same field name is fine in the other tenant (names are per-business).
    const fieldB = await clients.createCustomField(fixtures.businessB, "Facebook page", "LINK");
    expect(fieldB.id).not.toBe(fieldA.id);

    // Imported rows keyed by the tenant's own field id are stamped with businessId.
    const existing = await clients.clientEmailsForBusiness(fixtures.businessA);
    await clients.importClients(
      fixtures.businessA,
      fixtures.businessA,
      [{ name: "Custom A", email: "custom-a@isolation.test", customValues: { [fieldA.id]: "facebook.com/a" } }],
      existing,
    );
    const row = await db.client.findFirst({ where: { businessId: fixtures.businessA, name: "Custom A" } });
    expect(row?.customValues).toEqual({ [fieldA.id]: "facebook.com/a" });

    // Deleting the field strips its values from every client in the tenant.
    await clients.deleteCustomField(fixtures.businessA, fieldA.id);
    const stripped = await db.client.findFirst({ where: { businessId: fixtures.businessA, name: "Custom A" } });
    expect(stripped?.customValues).toBeNull();
  });
});

describe("email webhook", () => {
  it("rejects a wrong secret with 401 and mutates nothing", async () => {
    await rejectsWith(
      email.handleEmailWebhook({ secret: "wrong-secret", messageId: "msg-isol-a-123", status: "DELIVERED" }),
      401,
    );
    const record = await db.emailRecord.findUnique({ where: { id: fixtures.emailRecordA } });
    expect(record?.status).toBe("SENT");
  });

  it("applies a valid update but never echoes sensitive fields", async () => {
    const result = await email.handleEmailWebhook({
      secret: process.env.WEBHOOK_SECRET ?? "",
      messageId: "msg-isol-a-123",
      status: "DELIVERED",
    });

    expect(result.id).toBe(fixtures.emailRecordA);
    expect(result.status).toBe("DELIVERED");
    expect(result).not.toHaveProperty("to");
    expect(result).not.toHaveProperty("subject");
    expect(result).not.toHaveProperty("body");

    const record = await db.emailRecord.findUnique({ where: { id: fixtures.emailRecordA } });
    expect(record?.status).toBe("DELIVERED");
    expect(record?.deliveredAt).not.toBeNull();
  });

  it("rejects unknown message ids with 404", async () => {
    await rejectsWith(
      email.handleEmailWebhook({
        secret: process.env.WEBHOOK_SECRET ?? "",
        messageId: "no-such-message",
        status: "DELIVERED",
      }),
      404,
    );
  });
});
