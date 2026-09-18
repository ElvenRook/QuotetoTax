import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

// ---------------------------------------------------------------------------
// 1. Environment — must be set before ANY app import
// ---------------------------------------------------------------------------

const DB_PATH = path.join(os.tmpdir(), `qtt-team-scope-test-${process.pid}.db`);

process.env.DATABASE_URL = `file:${DB_PATH.replace(/\\/g, "/")}`;
process.env.WEBHOOK_SECRET = "team-scope-test-webhook-secret";

// ---------------------------------------------------------------------------
// 2. Mocks
// ---------------------------------------------------------------------------

vi.mock("server-only", () => ({}));

// ---------------------------------------------------------------------------
// 3. Dynamic imports
// ---------------------------------------------------------------------------

let db: PrismaClient;
let listClients: typeof import("@/server/clients").listClients;
let assignClientToTeam: typeof import("@/server/clients").assignClientToTeam;
let listQuotations: typeof import("@/server/quotations-dashboard").listQuotations;
let listInvoices: typeof import("@/server/invoices").listInvoices;
let listCalendarItems: typeof import("@/server/calendar").listCalendarItems;

// ---------------------------------------------------------------------------
// 4. Setup / teardown
// ---------------------------------------------------------------------------

let businessId: string;
let orgId: string;
let teamAId: string;
let teamBId: string;
let clientAId: string;
let clientBId: string;
let userAId: string;
let userBId: string;

beforeAll(async () => {
  execSync("npx prisma db push --skip-generate --accept-data-loss", {
    cwd: process.cwd(),
    env: process.env,
    stdio: "pipe",
  });

  [db, { listClients }, { assignClientToTeam }, { listQuotations }, { listInvoices }, { listCalendarItems }] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/server/clients"),
    import("@/server/clients"),
    import("@/server/quotations-dashboard"),
    import("@/server/invoices"),
    import("@/server/calendar"),
  ]);

  // Seed minimal test data
  const user = await db.user.create({
    data: { name: "Owner", email: `team-scope-owner-${process.pid}@test.test`, emailVerified: true },
  });

  const business = await db.business.create({
    data: {
      name: "Test Business",
      slug: `test-biz-scope-${process.pid}`,
      ownerId: user.id,
    },
  });
  businessId = business.id;

  const org = await db.organization.create({
    data: {
      id: `org-team-scope-${process.pid}`,
      name: "Test Org",
      slug: `test-org-scope-${process.pid}`,
    },
  });
  orgId = org.id;

  await db.business.update({
    where: { id: businessId },
    data: { organizationId: orgId },
  });

  // Create teams
  const teamA = await db.team.create({
    data: { name: "Electrical", organizationId: orgId },
  });
  teamAId = teamA.id;

  const teamB = await db.team.create({
    data: { name: "Plumbing", organizationId: orgId },
  });
  teamBId = teamB.id;

  // Create users for calendar event assignment
  userAId = (await db.user.create({
    data: { name: "Engineer A", email: `eng-a-${process.pid}@test.test`, emailVerified: true },
  })).id;

  userBId = (await db.user.create({
    data: { name: "Engineer B", email: `eng-b-${process.pid}@test.test`, emailVerified: true },
  })).id;

  // Assign users to teams
  await db.teamMember.create({
    data: { teamId: teamAId, userId: userAId, role: "member" },
  });
  await db.teamMember.create({
    data: { teamId: teamBId, userId: userBId, role: "member" },
  });

  // Create clients
  clientAId = (await db.client.create({
    data: { businessId, organizationId: orgId, name: "Client A" },
  })).id;

  clientBId = (await db.client.create({
    data: { businessId, organizationId: orgId, name: "Client B" },
  })).id;

  // Assign: Client A → Team A, Client B → Team B
  await assignClientToTeam(businessId, orgId, clientAId, teamAId);
  await assignClientToTeam(businessId, orgId, clientBId, teamBId);

  // Create quotations for each client
  await db.quotation.create({
    data: {
      businessId,
      organizationId: orgId,
      quoteNumber: `QT-TEST-A-${process.pid}`,
      title: "Quote for Client A",
      status: "DRAFT",
      clientId: clientAId,
      createdById: user.id,
    },
  });

  await db.quotation.create({
    data: {
      businessId,
      organizationId: orgId,
      quoteNumber: `QT-TEST-B-${process.pid}`,
      title: "Quote for Client B",
      status: "DRAFT",
      clientId: clientBId,
      createdById: user.id,
    },
  });

  // Create invoices for each client
  await db.invoice.create({
    data: {
      businessId,
      organizationId: orgId,
      invoiceNumber: `INV-TEST-A-${process.pid}`,
      title: "Invoice for Client A",
      status: "DRAFT",
      type: "INVOICE",
      clientId: clientAId,
      createdById: user.id,
      netSubtotalPence: 10000n,
      vatAmountPence: 2000n,
      grandTotalPence: 12000n,
    },
  });

  await db.invoice.create({
    data: {
      businessId,
      organizationId: orgId,
      invoiceNumber: `INV-TEST-B-${process.pid}`,
      title: "Invoice for Client B",
      status: "DRAFT",
      type: "INVOICE",
      clientId: clientBId,
      createdById: user.id,
      netSubtotalPence: 20000n,
      vatAmountPence: 4000n,
      grandTotalPence: 24000n,
    },
  });

  // Create calendar events assigned to each user
  await db.calendarEvent.create({
    data: {
      businessId,
      organizationId: orgId,
      title: "Event for Engineer A",
      date: new Date("2026-09-15"),
      assignedToId: userAId,
    },
  });

  await db.calendarEvent.create({
    data: {
      businessId,
      organizationId: orgId,
      title: "Event for Engineer B",
      date: new Date("2026-09-16"),
      assignedToId: userBId,
    },
  });
}, 60_000);

afterAll(async () => {
  await db?.$disconnect();
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    fs.rmSync(`${DB_PATH}${suffix}`, { force: true });
  }
});

describe("Team-scoped data filtering", () => {
  describe("listClients", () => {
    it("returns all clients when no team is active", async () => {
      const result = await listClients(businessId, {});
      expect(result.items.map((c) => c.id).sort()).toEqual([clientAId, clientBId].sort());
    });

    it("returns only clients in the active team", async () => {
      const result = await listClients(businessId, { teamId: teamAId });
      expect(result.items.map((c) => c.id)).toEqual([clientAId]);
    });

    it("returns only clients in team B", async () => {
      const result = await listClients(businessId, { teamId: teamBId });
      expect(result.items.map((c) => c.id)).toEqual([clientBId]);
    });
  });

  describe("listQuotations", () => {
    it("returns all quotations when no team is active", async () => {
      const result = await listQuotations(businessId, {});
      expect(result.items.length).toBe(2);
    });

    it("returns only quotations for clients in the active team", async () => {
      const result = await listQuotations(businessId, { teamId: teamAId });
      expect(result.items.length).toBe(1);
      expect(result.items[0].clientId).toBe(clientAId);
    });

    it("returns only quotations for clients in team B", async () => {
      const result = await listQuotations(businessId, { teamId: teamBId });
      expect(result.items.length).toBe(1);
      expect(result.items[0].clientId).toBe(clientBId);
    });
  });

  describe("listInvoices", () => {
    it("returns all invoices when no team is active", async () => {
      const result = await listInvoices(businessId, {});
      expect(result.items.length).toBe(2);
    });

    it("returns only invoices for clients in the active team", async () => {
      const result = await listInvoices(businessId, { teamId: teamAId });
      expect(result.items.length).toBe(1);
      expect(result.items[0].clientId).toBe(clientAId);
    });

    it("returns only invoices for clients in team B", async () => {
      const result = await listInvoices(businessId, { teamId: teamBId });
      expect(result.items.length).toBe(1);
      expect(result.items[0].clientId).toBe(clientBId);
    });
  });

  describe("listCalendarItems", () => {
    it("returns all events when no team is active", async () => {
      const result = await listCalendarItems(userAId, businessId, "2026-09-01", "2026-09-30");
      expect(result.length).toBe(2);
    });

    it("returns only events assigned to users in the active team", async () => {
      const result = await listCalendarItems(userAId, businessId, "2026-09-01", "2026-09-30", teamAId);
      expect(result.length).toBe(1);
      expect(result[0].kind).toBe("event");
      if (result[0].kind === "event") expect(result[0].assignedToId).toBe(userAId);
    });

    it("returns only events assigned to users in team B", async () => {
      const result = await listCalendarItems(userAId, businessId, "2026-09-01", "2026-09-30", teamBId);
      expect(result.length).toBe(1);
      expect(result[0].kind).toBe("event");
      if (result[0].kind === "event") expect(result[0].assignedToId).toBe(userBId);
    });
  });
});
