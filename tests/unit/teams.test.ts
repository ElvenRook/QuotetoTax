import { execSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import type { PrismaClient } from "@prisma/client";

// ---------------------------------------------------------------------------
// 1. Environment — must be set before ANY app import
// ---------------------------------------------------------------------------

const DB_PATH = path.join(os.tmpdir(), `qtt-teams-test-${process.pid}.db`);

process.env.DATABASE_URL = `file:${DB_PATH.replace(/\\/g, "/")}`;
process.env.WEBHOOK_SECRET = "teams-test-webhook-secret";

// ---------------------------------------------------------------------------
// 2. Mocks
// ---------------------------------------------------------------------------

vi.mock("server-only", () => ({}));

// ---------------------------------------------------------------------------
// 3. Dynamic imports
// ---------------------------------------------------------------------------

let db: PrismaClient;
let recountTeamMembers: typeof import("@/server/teams").recountTeamMembers;
let recountAllTeamMembers: typeof import("@/server/teams").recountAllTeamMembers;
let recountAllTeams: typeof import("@/server/teams").recountAllTeams;
let setActiveTeam: typeof import("@/server/teams").setActiveTeam;
let getUserOrgTeams: typeof import("@/server/teams").getUserOrgTeams;
let isTeamMember: typeof import("@/server/teams").isTeamMember;

// ---------------------------------------------------------------------------
// 4. Setup / teardown
// ---------------------------------------------------------------------------

beforeAll(async () => {
  execSync("npx prisma db push --skip-generate --accept-data-loss", {
    cwd: process.cwd(),
    env: process.env,
    stdio: "pipe",
  });

  [db, { recountTeamMembers }, { recountAllTeamMembers }, { recountAllTeams }, { setActiveTeam }, { getUserOrgTeams }, { isTeamMember }] = await Promise.all([
    import("@/server/db").then((m) => m.db),
    import("@/server/teams"),
    import("@/server/teams"),
    import("@/server/teams"),
    import("@/server/teams"),
    import("@/server/teams"),
    import("@/server/teams"),
  ]);
}, 60_000);

afterAll(async () => {
  await db?.$disconnect();
  for (const suffix of ["", "-journal", "-wal", "-shm"]) {
    fs.rmSync(`${DB_PATH}${suffix}`, { force: true });
  }
});

// ---------------------------------------------------------------------------
// 5. Tests
// ---------------------------------------------------------------------------

describe("Team member count maintenance", () => {
  let orgId: string;
  let teamId: string;
  let userIds: string[];

  beforeAll(async () => {
    const ts = Date.now();

    const org = await db.organization.create({
      data: { id: `org-teams-${ts}`, name: "Test Org", slug: `test-org-${ts}` },
    });
    orgId = org.id;

    const team = await db.team.create({
      data: { id: `team-teams-${ts}`, name: "Test Team", organizationId: orgId, memberCount: 0 },
    });
    teamId = team.id;

    userIds = [];
    for (let i = 0; i < 3; i++) {
      const user = await db.user.create({
        data: { name: `User ${i}`, email: `teams-${ts}-${i}@test.test`, emailVerified: true },
      });
      userIds.push(user.id);
      await db.member.create({
        data: { organizationId: orgId, userId: user.id, role: "member" },
      });
    }
  });

  it("starts with memberCount 0", async () => {
    const team = await db.team.findUnique({ where: { id: teamId } });
    expect(team?.memberCount).toBe(0);
  });

  it("recountTeamMembers returns correct count after adding members", async () => {
    await db.teamMember.create({
      data: { teamId, userId: userIds[0], role: "member" },
    });
    await db.teamMember.create({
      data: { teamId, userId: userIds[1], role: "member" },
    });

    const count = await recountTeamMembers(teamId);
    expect(count).toBe(2);

    const team = await db.team.findUnique({ where: { id: teamId } });
    expect(team?.memberCount).toBe(2);
  });

  it("recountTeamMembers returns correct count after removing a member", async () => {
    await db.teamMember.deleteMany({
      where: { teamId, userId: userIds[1] },
    });

    const count = await recountTeamMembers(teamId);
    expect(count).toBe(1);

    const team = await db.team.findUnique({ where: { id: teamId } });
    expect(team?.memberCount).toBe(1);
  });

  it("recountTeamMembers handles team with no members", async () => {
    await db.teamMember.deleteMany({ where: { teamId } });

    const count = await recountTeamMembers(teamId);
    expect(count).toBe(0);

    const team = await db.team.findUnique({ where: { id: teamId } });
    expect(team?.memberCount).toBe(0);
  });

  it("recountAllTeamMembers recounts all teams in an org", async () => {
    const ts2 = Date.now();
    const team2 = await db.team.create({
      data: { id: `team2-teams-${ts2}`, name: "Team 2", organizationId: orgId, memberCount: 99 },
    });

    await db.teamMember.create({
      data: { teamId, userId: userIds[0], role: "member" },
    });
    await db.teamMember.create({
      data: { teamId: team2.id, userId: userIds[1], role: "member" },
    });
    await db.teamMember.create({
      data: { teamId: team2.id, userId: userIds[2], role: "member" },
    });

    await recountAllTeamMembers(orgId);

    const t1 = await db.team.findUnique({ where: { id: teamId } });
    const t2 = await db.team.findUnique({ where: { id: team2.id } });

    expect(t1?.memberCount).toBe(1);
    expect(t2?.memberCount).toBe(2);

    // Cleanup
    await db.teamMember.deleteMany({ where: { teamId: team2.id } });
    await db.team.delete({ where: { id: team2.id } });
    await db.teamMember.deleteMany({ where: { teamId } });
  });

  it("recountAllTeams recounts every team globally", async () => {
    await db.teamMember.create({
      data: { teamId, userId: userIds[0], role: "member" },
    });

    const results = await recountAllTeams();

    expect(results.length).toBeGreaterThanOrEqual(1);
    const ownResult = results.find((r) => r.teamId === teamId);
    expect(ownResult?.count).toBe(1);
  });

  it("handles memberCount drift (fixed by recount)", async () => {
    // Add a second member for this test
    await db.teamMember.create({
      data: { teamId, userId: userIds[1], role: "member" },
    });

    // Manually corrupt memberCount
    await db.team.update({
      where: { id: teamId },
      data: { memberCount: 999 },
    });

    const before = await db.team.findUnique({ where: { id: teamId } });
    expect(before?.memberCount).toBe(999);

    // Recount fixes it
    const count = await recountTeamMembers(teamId);
    expect(count).toBe(2);

    const after = await db.team.findUnique({ where: { id: teamId } });
    expect(after?.memberCount).toBe(2);
  });
});

// ---------------------------------------------------------------------------
// Active team helpers
// ---------------------------------------------------------------------------

describe("Active team persistence", () => {
  let orgId: string;
  let team1Id: string;
  let team2Id: string;
  let userId: string;
  let sessionId: string;

  beforeAll(async () => {
    const ts = Date.now();

    const org = await db.organization.create({
      data: { id: `org-active-${ts}`, name: "Active Org", slug: `active-org-${ts}` },
    });
    orgId = org.id;

    const t1 = await db.team.create({
      data: { name: "Alpha Team", organizationId: orgId, memberCount: 0 },
    });
    team1Id = t1.id;

    const t2 = await db.team.create({
      data: { name: "Beta Team", organizationId: orgId, memberCount: 0 },
    });
    team2Id = t2.id;

    const user = await db.user.create({
      data: { name: "Active User", email: `active-${ts}@test.test`, emailVerified: true },
    });
    userId = user.id;

    await db.member.create({
      data: { organizationId: orgId, userId, role: "owner" },
    });

    // Add user to both teams
    await db.teamMember.create({
      data: { teamId: team1Id, userId, role: "member" },
    });
    await db.teamMember.create({
      data: { teamId: team2Id, userId, role: "member" },
    });

    // Create a session for the user
    const session = await db.session.create({
      data: {
        userId,
        token: `active-test-token-${ts}`,
        expiresAt: new Date(Date.now() + 86400000),
      },
    });
    sessionId = session.id;
  });

  it("setActiveTeam sets team on session", async () => {
    const result = await setActiveTeam(sessionId, team1Id, orgId);
    expect(result).toBe(team1Id);

    const session = await db.session.findUnique({ where: { id: sessionId } });
    expect(session?.activeTeamId).toBe(team1Id);
  });

  it("setActiveTeam switches to a different team", async () => {
    const result = await setActiveTeam(sessionId, team2Id, orgId);
    expect(result).toBe(team2Id);

    const session = await db.session.findUnique({ where: { id: sessionId } });
    expect(session?.activeTeamId).toBe(team2Id);
  });

  it("setActiveTeam clears team (All Teams)", async () => {
    const result = await setActiveTeam(sessionId, null, orgId);
    expect(result).toBeNull();

    const session = await db.session.findUnique({ where: { id: sessionId } });
    expect(session?.activeTeamId).toBeNull();
  });

  it("setActiveTeam rejects team from wrong org", async () => {
    // First set to a valid team
    await setActiveTeam(sessionId, team1Id, orgId);

    const ts2 = Date.now();
    const otherOrg = await db.organization.create({
      data: { id: `org-other-${ts2}`, name: "Other Org", slug: `other-${ts2}` },
    });
    const otherTeam = await db.team.create({
      data: { name: "Other Team", organizationId: otherOrg.id, memberCount: 0 },
    });

    const result = await setActiveTeam(sessionId, otherTeam.id, orgId);
    expect(result).toBeNull();

    // Session unchanged — still team1Id
    const session = await db.session.findUnique({ where: { id: sessionId } });
    expect(session?.activeTeamId).toBe(team1Id);
  });

  it("setActiveTeam rejects non-existent team", async () => {
    const result = await setActiveTeam(sessionId, "non-existent-id", orgId);
    expect(result).toBeNull();
  });

  it("getUserOrgTeams returns user's teams in the org", async () => {
    const teams = await getUserOrgTeams(userId, orgId);
    expect(teams.length).toBe(2);
    expect(teams.map((t) => t.id)).toContain(team1Id);
    expect(teams.map((t) => t.id)).toContain(team2Id);
  });

  it("getUserOrgTeams returns empty for user with no teams", async () => {
    const ts3 = Date.now();
    const lonely = await db.user.create({
      data: { name: "Lonely", email: `lonely-${ts3}@test.test`, emailVerified: true },
    });
    const teams = await getUserOrgTeams(lonely.id, orgId);
    expect(teams.length).toBe(0);
  });

  it("isTeamMember returns true for members", async () => {
    expect(await isTeamMember(userId, team1Id)).toBe(true);
  });

  it("isTeamMember returns false for non-members", async () => {
    const ts4 = Date.now();
    const outsider = await db.user.create({
      data: { name: "Outsider", email: `outsider-${ts4}@test.test`, emailVerified: true },
    });
    expect(await isTeamMember(outsider.id, team1Id)).toBe(false);
  });
});
