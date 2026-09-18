import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

// ---------------------------------------------------------------------------
// 1. Environment — must be set before ANY app import
// ---------------------------------------------------------------------------

const DB_PATH = path.join(os.tmpdir(), `qtt-client-team-test-${process.pid}.db`);

process.env.DATABASE_URL = `file:${DB_PATH.replace(/\\/g, "/")}`;
process.env.WEBHOOK_SECRET = "client-team-test-webhook-secret";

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
let removeClientFromTeam: typeof import("@/server/clients").removeClientFromTeam;
let setClientTeams: typeof import("@/server/clients").setClientTeams;
let getClientTeamIds: typeof import("@/server/clients").getClientTeamIds;

// ---------------------------------------------------------------------------
// 4. Setup / teardown
// ---------------------------------------------------------------------------

let businessId: string;
let orgId: string;
let teamAId: string;
let teamBId: string;
let client1Id: string;
let client2Id: string;
let client3Id: string;

beforeAll(async () => {
  execSync("npx prisma db push --skip-generate --accept-data-loss", {
    cwd: process.cwd(),
    env: process.env,
    stdio: "pipe",
  });

  [db, { listClients }, { assignClientToTeam }, { removeClientFromTeam }, { setClientTeams }, { getClientTeamIds }] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/server/clients"),
    import("@/server/clients"),
    import("@/server/clients"),
    import("@/server/clients"),
    import("@/server/clients"),
  ]);

  // Seed minimal test data — need a User for Business.ownerId
  const user = await db.user.create({
    data: { name: "Test User", email: `client-team-${process.pid}@test.test`, emailVerified: true },
  });

  const business = await db.business.create({
    data: {
      name: "Test Business",
      slug: `test-biz-${process.pid}`,
      ownerId: user.id,
    },
  });
  businessId = business.id;

  const org = await db.organization.create({
    data: {
      id: `org-client-team-${process.pid}`,
      name: "Test Org",
      slug: `test-org-${process.pid}`,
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

  // Create clients
  const c1 = await db.client.create({
    data: { businessId, organizationId: orgId, name: "Client A" },
  });
  client1Id = c1.id;

  const c2 = await db.client.create({
    data: { businessId, organizationId: orgId, name: "Client B" },
  });
  client2Id = c2.id;

  const c3 = await db.client.create({
    data: { businessId, organizationId: orgId, name: "Client C" },
  });
  client3Id = c3.id;

  // Assign: Client A → Team A, Client B → Team B, Client C → both
  await assignClientToTeam(businessId, orgId, client1Id, teamAId);
  await assignClientToTeam(businessId, orgId, client2Id, teamBId);
  await assignClientToTeam(businessId, orgId, client3Id, teamAId);
  await assignClientToTeam(businessId, orgId, client3Id, teamBId);
}, 60_000);

afterAll(async () => {
  await db?.$disconnect();
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    fs.rmSync(`${DB_PATH}${suffix}`, { force: true });
  }
});

describe("ClientTeam assignment", () => {
  it("assignClientToTeam creates a join row", async () => {
    const teamIds = await getClientTeamIds(client1Id);
    expect(teamIds).toContain(teamAId);
  });

  it("assignClientToTeam is idempotent", async () => {
    await assignClientToTeam(businessId, orgId, client1Id, teamAId);
    const teamIds = await getClientTeamIds(client1Id);
    expect(teamIds.filter((id) => id === teamAId)).toHaveLength(1);
  });

  it("getClientTeamIds returns all assigned teams", async () => {
    const teamIds = await getClientTeamIds(client3Id);
    expect(teamIds).toContain(teamAId);
    expect(teamIds).toContain(teamBId);
  });

  it("removeClientFromTeam removes the assignment", async () => {
    await removeClientFromTeam(businessId, client3Id, teamAId);
    const teamIds = await getClientTeamIds(client3Id);
    expect(teamIds).not.toContain(teamAId);
    expect(teamIds).toContain(teamBId);
    // Re-add for subsequent tests
    await assignClientToTeam(businessId, orgId, client3Id, teamAId);
  });

  it("setClientTeams replaces all assignments atomically", async () => {
    await setClientTeams(businessId, orgId, client3Id, [teamAId]);
    const teamIds = await getClientTeamIds(client3Id);
    expect(teamIds).toEqual([teamAId]);
    // Restore for subsequent tests
    await assignClientToTeam(businessId, orgId, client3Id, teamBId);
  });

  it("setClientTeams with empty array clears all assignments", async () => {
    await setClientTeams(businessId, orgId, client2Id, []);
    const teamIds = await getClientTeamIds(client2Id);
    expect(teamIds).toHaveLength(0);
    // Restore
    await assignClientToTeam(businessId, orgId, client2Id, teamBId);
  });
});

describe("listClients team filtering", () => {
  it("returns all clients when no teamId filter", async () => {
    const result = await listClients(businessId);
    expect(result.items).toHaveLength(3);
  });

  it("filters clients by team assignment", async () => {
    const result = await listClients(businessId, { teamId: teamAId });
    expect(result.items).toHaveLength(2);
    const names = result.items.map((c) => c.name).sort();
    expect(names).toEqual(["Client A", "Client C"]);
  });

  it("filters clients by team B", async () => {
    const result = await listClients(businessId, { teamId: teamBId });
    expect(result.items).toHaveLength(2);
    const names = result.items.map((c) => c.name).sort();
    expect(names).toEqual(["Client B", "Client C"]);
  });

  it("returns empty when filtering by unassigned team", async () => {
    const fakeTeamId = "nonexistent-team";
    const result = await listClients(businessId, { teamId: fakeTeamId });
    expect(result.items).toHaveLength(0);
    expect(result.total).toBe(0);
  });

  it("includes clientTeams in results", async () => {
    const result = await listClients(businessId, { teamId: teamAId });
    const clientA = result.items.find((c) => c.name === "Client A");
    expect(clientA).toBeDefined();
    expect(clientA!.clientTeams).toEqual([{ teamId: teamAId }]);
  });

  it("respects team filter with search query", async () => {
    const result = await listClients(businessId, { teamId: teamAId, q: "Client A" });
    expect(result.items).toHaveLength(1);
    expect(result.items[0].name).toBe("Client A");
  });

  it("returns empty when search doesn't match team-filtered clients", async () => {
    const result = await listClients(businessId, { teamId: teamAId, q: "Client B" });
    expect(result.items).toHaveLength(0);
  });
});
