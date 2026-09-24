import { describe, expect, it, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// AP-02 — listCertificates pagination clamps (take ≤ 100, skip ≥ 0)
// ---------------------------------------------------------------------------

const dbMock = vi.hoisted(() => ({
  certificate: {
    findMany: vi.fn().mockResolvedValue([]),
    count: vi.fn().mockResolvedValue(0),
    findFirst: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("@/server/db", () => ({ db: dbMock }));
vi.mock("@/lib/log", () => ({ log: vi.fn() }));
vi.mock("@/server/notifications", () => ({
  NOTIFICATION_TYPES: {},
  notifyAssignedUser: vi.fn(),
}));

import { listCertificates } from "@/server/certificates";

describe("AP-02 — listCertificates pagination clamps", () => {
  beforeEach(() => {
    dbMock.certificate.findMany.mockClear();
    dbMock.certificate.count.mockClear();
    dbMock.certificate.findMany.mockResolvedValue([]);
    dbMock.certificate.count.mockResolvedValue(0);
  });

  it("clamps take=9999 to 100", async () => {
    await listCertificates("biz-1", { take: 9999 });
    expect(dbMock.certificate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 100 }),
    );
  });

  it("clamps take=0 / negative take to at least 1", async () => {
    await listCertificates("biz-1", { take: 0 });
    expect(dbMock.certificate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 1 }),
    );
    dbMock.certificate.findMany.mockClear();

    await listCertificates("biz-1", { take: -5 });
    expect(dbMock.certificate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 1 }),
    );
  });

  it("clamps negative skip to 0", async () => {
    await listCertificates("biz-1", { skip: -100 });
    expect(dbMock.certificate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ skip: 0 }),
    );
  });

  it("defaults to take=50 when omitted", async () => {
    await listCertificates("biz-1", {});
    expect(dbMock.certificate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 50, skip: 0 }),
    );
  });

  it("passes through in-range values", async () => {
    await listCertificates("biz-1", { take: 25, skip: 10 });
    expect(dbMock.certificate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 25, skip: 10 }),
    );
  });

  it("always scopes the query to businessId", async () => {
    await listCertificates("biz-1", { take: 5 });
    expect(dbMock.certificate.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ businessId: "biz-1" }),
      }),
    );
  });
});
