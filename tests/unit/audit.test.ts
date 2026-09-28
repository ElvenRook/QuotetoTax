import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  create: vi.fn(),
  createMany: vi.fn(),
  findUnique: vi.fn(),
  findMany: vi.fn(),
  count: vi.fn(),
  requireOrg: vi.fn(),
  authorizeOrg: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/server/db", () => ({
  db: {
    auditEvent: { create: mocks.create, createMany: mocks.createMany, findMany: mocks.findMany, count: mocks.count },
    business: { findUnique: mocks.findUnique },
  },
}));
vi.mock("@/server/org", () => ({ requireOrg: mocks.requireOrg }));
vi.mock("@/server/authorize-org", () => ({ authorizeOrg: mocks.authorizeOrg }));

import { writeAudit, flushAudits } from "@/server/audit";
import { GET } from "@/app/api/audit/route";

describe("writeAudit", () => {
  beforeEach(async () => {
    await flushAudits(); // drain any rows buffered by a previous test
    mocks.create.mockReset().mockResolvedValue(undefined);
    mocks.createMany.mockReset().mockResolvedValue({ count: 0 });
    mocks.findUnique.mockReset().mockResolvedValue(null);
  });

  it("persists org-less events (auth guard/failures) instead of dropping them", async () => {
    await writeAudit({ action: "auth.signin_failed", ip: "1.2.3.4" });

    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        action: "auth.signin_failed",
        organizationId: null,
        businessId: null,
        userId: null,
        ip: "1.2.3.4",
      }),
    });
  });

  it("resolves the organization from businessId when present", async () => {
    mocks.findUnique.mockResolvedValue({ organizationId: "org-9" });

    await writeAudit({ action: "ai.guard_blocked", businessId: "biz-1", ip: "2.3.4.5" });

    expect(mocks.findUnique).toHaveBeenCalledWith({
      where: { id: "biz-1" },
      select: { organizationId: true },
    });
    expect(mocks.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ organizationId: "org-9", businessId: "biz-1" }),
    });
  });

  it("batches app actions into createMany with the explicit organizationId", async () => {
    await writeAudit({ action: "business.create", organizationId: "org-2", businessId: "biz-2" });
    await flushAudits();

    expect(mocks.findUnique).not.toHaveBeenCalled();
    expect(mocks.createMany).toHaveBeenCalledWith({
      data: [expect.objectContaining({ action: "business.create", organizationId: "org-2", businessId: "biz-2" })],
    });
  });

  it("never breaks the business flow when the write fails", async () => {
    mocks.createMany.mockRejectedValue(new Error("db down"));

    await expect(writeAudit({ action: "quotation.create", organizationId: "org-3" })).resolves.toBeUndefined();
    await expect(flushAudits()).resolves.toBeUndefined();
  });

  it("mirrors failed sign-ins to structured logs at warn level", async () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});

    await writeAudit({ action: "auth.signin_failed", ip: "5.6.7.8" });

    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"auth.signin_failed"'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('"5.6.7.8"'));
  });

  it("mirrors successful sign-ins to structured logs at info level", async () => {
    const info = vi.spyOn(console, "log").mockImplementation(() => {});

    await writeAudit({ action: "auth.signin_success", ip: "5.6.7.8" });

    expect(info).toHaveBeenCalledWith(expect.stringContaining('"auth.signin_success"'));
  });
});

describe("GET /api/audit", () => {
  beforeEach(() => {
    mocks.create.mockReset().mockResolvedValue(undefined);
    mocks.findUnique.mockReset().mockResolvedValue(null);
    mocks.findMany.mockReset().mockResolvedValue([]);
    mocks.count.mockReset().mockResolvedValue(0);
    mocks.requireOrg.mockReset().mockResolvedValue({
      session: { user: { id: "u1" } },
      orgId: "org-1",
      role: "OWNER",
      memberId: "m1",
      businessId: "biz-1",
      business: {},
      customPermissions: [],
      activeTeamId: null,
      uaChanged: false,
    });
    mocks.authorizeOrg.mockReset().mockReturnValue(undefined);
  });

  it("includes org-less rows and treats the action filter as a prefix", async () => {
    const req = new Request("http://localhost/api/audit?action=auth") as unknown as NextRequest;

    const res = await GET(req);

    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          OR: [{ businessId: "biz-1" }, { businessId: null, userId: "u1" }],
          action: { startsWith: "auth" },
        },
      }),
    );
    expect(res.status).toBe(200);
  });

  it("omits the action clause when unfiltered but still includes null-tenant rows", async () => {
    const req = new Request("http://localhost/api/audit") as unknown as NextRequest;

    await GET(req);

    expect(mocks.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { OR: [{ businessId: "biz-1" }, { businessId: null, userId: "u1" }] },
      }),
    );
  });

  it("returns human labels for newly-visible auth actions", async () => {
    mocks.findMany.mockResolvedValue([
      {
        id: "a1",
        action: "auth.signin_failed",
        ip: "9.9.9.9",
        createdAt: new Date("2026-09-23T10:00:00Z"),
        user: null,
        quotation: null,
        invoice: null,
      },
    ]);
    mocks.count.mockResolvedValue(1);

    const res = await GET(new Request("http://localhost/api/audit?action=auth") as unknown as NextRequest);
    const body = await res.json();

    expect(body.data.items[0].actionLabel).toBe("Sign-in failed");
    expect(body.data.items[0].userName).toBe("System");
  });
});
