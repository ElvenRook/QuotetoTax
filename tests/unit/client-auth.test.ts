import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";

const dbMock = vi.hoisted(() => ({
  client: { findFirst: vi.fn() },
  clientPortalToken: {
    create: vi.fn(),
    findUnique: vi.fn(),
    update: vi.fn(),
    deleteMany: vi.fn(),
  },
  clientSession: {
    create: vi.fn(),
    findUnique: vi.fn(),
    delete: vi.fn(),
    deleteMany: vi.fn(),
  },
}));

vi.mock("@/server/db", () => ({ db: dbMock }));

import {
  createMagicLinkToken,
  verifyMagicLinkToken,
  createPortalSession,
  validatePortalSession,
  destroyPortalSession,
  destroyAllClientSessions,
  extractPortalToken,
  PORTAL_SESSION_COOKIE,
} from "@/server/client-auth";

const NOW = new Date("2026-09-10T12:00:00.000Z");

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
});

afterEach(() => {
  vi.useRealTimers();
});

// ---------------------------------------------------------------------------
// createMagicLinkToken
// ---------------------------------------------------------------------------

describe("createMagicLinkToken", () => {
  it("creates a token for a portal-enabled client", async () => {
    vi.mocked(dbMock.client.findFirst).mockResolvedValue({
      id: "c-1",
      portalEnabled: true,
      email: "client@example.com",
    } as never);
    vi.mocked(dbMock.clientPortalToken.create).mockResolvedValue({
      id: "t-1",
      token: "generated-token",
      expiresAt: new Date(NOW.getTime() + 15 * 60_000),
    } as never);

    const result = await createMagicLinkToken("biz-1", "c-1", "client@example.com");

    // Token is generated internally (randomBytes) — verify it was created and returned
    expect(typeof result.token).toBe("string");
    expect(result.token.length).toBeGreaterThan(0);
    expect(result.expiresAt.getTime()).toBe(NOW.getTime() + 15 * 60_000);
    expect(dbMock.clientPortalToken.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          clientId: "c-1",
          email: "client@example.com",
        }),
      }),
    );
  });

  it("throws 404 if client not found", async () => {
    vi.mocked(dbMock.client.findFirst).mockResolvedValue(null);
    await expect(createMagicLinkToken("biz-1", "c-1", "x@x.com")).rejects.toMatchObject({ status: 404 });
  });

  it("throws 403 if portal not enabled", async () => {
    vi.mocked(dbMock.client.findFirst).mockResolvedValue({
      id: "c-1",
      portalEnabled: false,
      email: "client@example.com",
    } as never);
    await expect(createMagicLinkToken("biz-1", "c-1", "x@x.com")).rejects.toMatchObject({ status: 403 });
  });
});

// ---------------------------------------------------------------------------
// verifyMagicLinkToken
// ---------------------------------------------------------------------------

describe("verifyMagicLinkToken", () => {
  it("validates a fresh token and stamps usedAt", async () => {
    const futureExpiry = new Date(NOW.getTime() + 10 * 60_000);
    vi.mocked(dbMock.clientPortalToken.findUnique).mockResolvedValue({
      id: "t-1",
      token: "valid-token",
      usedAt: null,
      expiresAt: futureExpiry,
      client: {
        id: "c-1",
        businessId: "biz-1",
        organizationId: "org-1",
        portalEnabled: true,
        deletedAt: null,
      },
    } as never);
    vi.mocked(dbMock.clientPortalToken.update).mockResolvedValue({ id: "t-1" } as never);

    const result = await verifyMagicLinkToken("valid-token");

    expect(result).toEqual({ clientId: "c-1", businessId: "biz-1", organizationId: "org-1" });
    expect(dbMock.clientPortalToken.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ usedAt: expect.any(Date) }) }),
    );
  });

  it("rejects an already-used token", async () => {
    vi.mocked(dbMock.clientPortalToken.findUnique).mockResolvedValue({
      id: "t-1",
      token: "used-token",
      usedAt: new Date(),
      expiresAt: new Date(NOW.getTime() + 10 * 60_000),
      client: {
        id: "c-1",
        businessId: "biz-1",
        organizationId: "org-1",
        portalEnabled: true,
        deletedAt: null,
      },
    } as never);

    await expect(verifyMagicLinkToken("used-token")).rejects.toMatchObject({ status: 401 });
  });

  it("rejects an expired token", async () => {
    const pastExpiry = new Date(NOW.getTime() - 1 * 60_000);
    vi.mocked(dbMock.clientPortalToken.findUnique).mockResolvedValue({
      id: "t-1",
      token: "expired-token",
      usedAt: null,
      expiresAt: pastExpiry,
      client: {
        id: "c-1",
        businessId: "biz-1",
        organizationId: "org-1",
        portalEnabled: true,
        deletedAt: null,
      },
    } as never);

    await expect(verifyMagicLinkToken("expired-token")).rejects.toMatchObject({ status: 401 });
  });

  it("rejects if client portal is disabled", async () => {
    vi.mocked(dbMock.clientPortalToken.findUnique).mockResolvedValue({
      id: "t-1",
      token: "token",
      usedAt: null,
      expiresAt: new Date(NOW.getTime() + 10 * 60_000),
      client: {
        id: "c-1",
        businessId: "biz-1",
        organizationId: "org-1",
        portalEnabled: false,
        deletedAt: null,
      },
    } as never);

    await expect(verifyMagicLinkToken("token")).rejects.toMatchObject({ status: 403 });
  });

  it("rejects a non-existent token", async () => {
    vi.mocked(dbMock.clientPortalToken.findUnique).mockResolvedValue(null);
    await expect(verifyMagicLinkToken("no-such-token")).rejects.toMatchObject({ status: 401 });
  });
});

// ---------------------------------------------------------------------------
// createPortalSession
// ---------------------------------------------------------------------------

describe("createPortalSession", () => {
  it("creates a session with 30-day expiry", async () => {
    vi.mocked(dbMock.clientSession.create).mockResolvedValue({
      id: "s-1",
      token: "generated-session-token",
      expiresAt: new Date(NOW.getTime() + 30 * 24 * 60 * 60 * 1000),
    } as never);

    const result = await createPortalSession("c-1", "127.0.0.1", "Mozilla/5.0");

    // Token is generated internally — verify shape
    expect(typeof result.token).toBe("string");
    expect(result.token.length).toBeGreaterThan(0);
    expect(result.expiresAt.getTime()).toBe(NOW.getTime() + 30 * 24 * 60 * 60 * 1000);
    expect(dbMock.clientSession.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          clientId: "c-1",
          ip: "127.0.0.1",
          userAgent: "Mozilla/5.0",
        }),
      }),
    );
  });
});

// ---------------------------------------------------------------------------
// validatePortalSession
// ---------------------------------------------------------------------------

describe("validatePortalSession", () => {
  it("returns client context for a valid session", async () => {
    const futureExpiry = new Date(NOW.getTime() + 10 * 24 * 60 * 60 * 1000);
    vi.mocked(dbMock.clientSession.findUnique).mockResolvedValue({
      id: "s-1",
      token: "valid-session",
      expiresAt: futureExpiry,
      client: {
        id: "c-1",
        businessId: "biz-1",
        organizationId: "org-1",
        portalEnabled: true,
        deletedAt: null,
      },
    } as never);

    const result = await validatePortalSession("valid-session");
    expect(result).toEqual({ clientId: "c-1", businessId: "biz-1", organizationId: "org-1" });
  });

  it("returns null for an empty token", async () => {
    expect(await validatePortalSession("")).toBeNull();
  });

  it("returns null and cleans up for an expired session", async () => {
    const pastExpiry = new Date(NOW.getTime() - 1 * 60_000);
    vi.mocked(dbMock.clientSession.findUnique).mockResolvedValue({
      id: "s-1",
      token: "expired-session",
      expiresAt: pastExpiry,
      client: {
        id: "c-1",
        businessId: "biz-1",
        organizationId: "org-1",
        portalEnabled: true,
        deletedAt: null,
      },
    } as never);
    vi.mocked(dbMock.clientSession.delete).mockResolvedValue({ id: "s-1" } as never);

    const result = await validatePortalSession("expired-session");
    expect(result).toBeNull();
    expect(dbMock.clientSession.delete).toHaveBeenCalledWith({ where: { id: "s-1" } });
  });

  it("returns null and cleans up if client portal is disabled", async () => {
    vi.mocked(dbMock.clientSession.findUnique).mockResolvedValue({
      id: "s-1",
      token: "session",
      expiresAt: new Date(NOW.getTime() + 10 * 24 * 60 * 60 * 1000),
      client: {
        id: "c-1",
        businessId: "biz-1",
        organizationId: "org-1",
        portalEnabled: false,
        deletedAt: null,
      },
    } as never);
    vi.mocked(dbMock.clientSession.delete).mockResolvedValue({ id: "s-1" } as never);

    const result = await validatePortalSession("session");
    expect(result).toBeNull();
    expect(dbMock.clientSession.delete).toHaveBeenCalled();
  });

  it("returns null for a non-existent session", async () => {
    vi.mocked(dbMock.clientSession.findUnique).mockResolvedValue(null);
    expect(await validatePortalSession("no-such")).toBeNull();
  });
});

// ---------------------------------------------------------------------------
// destroyPortalSession
// ---------------------------------------------------------------------------

describe("destroyPortalSession", () => {
  it("deletes the session by token", async () => {
    vi.mocked(dbMock.clientSession.deleteMany).mockResolvedValue({ count: 1 } as never);
    await destroyPortalSession("token-to-kill");
    expect(dbMock.clientSession.deleteMany).toHaveBeenCalledWith({ where: { token: "token-to-kill" } });
  });
});

// ---------------------------------------------------------------------------
// destroyAllClientSessions
// ---------------------------------------------------------------------------

describe("destroyAllClientSessions", () => {
  it("deletes all sessions and tokens for a client", async () => {
    vi.mocked(dbMock.clientSession.deleteMany).mockResolvedValue({ count: 3 } as never);
    vi.mocked(dbMock.clientPortalToken.deleteMany).mockResolvedValue({ count: 2 } as never);

    await destroyAllClientSessions("c-1");

    expect(dbMock.clientSession.deleteMany).toHaveBeenCalledWith({ where: { clientId: "c-1" } });
    expect(dbMock.clientPortalToken.deleteMany).toHaveBeenCalledWith({ where: { clientId: "c-1" } });
  });
});

// ---------------------------------------------------------------------------
// extractPortalToken
// ---------------------------------------------------------------------------

describe("extractPortalToken", () => {
  it("extracts the portal session token from a cookie header", () => {
    const cookie = `qtt.session-token=abc123; ${PORTAL_SESSION_COOKIE}=my-session-token; other=val`;
    expect(extractPortalToken(cookie)).toBe("my-session-token");
  });

  it("returns null when cookie header is null", () => {
    expect(extractPortalToken(null)).toBeNull();
  });

  it("returns null when the cookie is not present", () => {
    expect(extractPortalToken("qtt.session-token=abc123")).toBeNull();
  });

  it("handles URL-encoded values", () => {
    const cookie = `${PORTAL_SESSION_COOKIE}=${encodeURIComponent("token with spaces")}`;
    expect(extractPortalToken(cookie)).toBe("token with spaces");
  });
});
