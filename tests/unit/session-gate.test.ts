import { beforeEach, describe, expect, it, vi } from "vitest";

const { authGetSession, sessionDelete, sessionUpdateMany } = vi.hoisted(() => ({
  authGetSession: vi.fn(),
  sessionDelete: vi.fn(),
  sessionUpdateMany: vi.fn(),
}));

vi.mock("@/server/auth", () => ({
  auth: { api: { getSession: authGetSession } },
}));

vi.mock("@/server/db", () => ({
  db: {
    session: { delete: sessionDelete, updateMany: sessionUpdateMany },
    user: { findUnique: vi.fn() },
  },
}));

vi.mock("@/lib/env", () => ({
  env: { sessionIdleTimeout: 7200, require2fa: false },
}));

vi.mock("@/server/businesses", () => ({
  getBusinessByOwnerIdOrDefault: vi.fn(),
}));

import { getSession, SESSION_TOUCH_THROTTLE_MS } from "@/server/session";

const IDLE_MS = 7200 * 1000;

function makeSession(overrides: Record<string, unknown> = {}) {
  return {
    session: {
      id: "sess-1",
      token: "tok-1",
      userId: "user-1",
      userAgent: "chrome|windows",
      updatedAt: new Date(),
      expiresAt: new Date(Date.now() + 43_200_000),
      ...overrides,
    },
    user: { id: "user-1", email: "a@b.c" },
  };
}

const H = () => new Headers({ "user-agent": "chrome|windows" });

beforeEach(() => {
  authGetSession.mockReset();
  sessionDelete.mockReset().mockResolvedValue({});
  sessionUpdateMany.mockReset().mockResolvedValue({ count: 1 });
});

describe("getSession — idle timeout (central session gate)", () => {
  it("returns null when better-auth has no session", async () => {
    authGetSession.mockResolvedValue(null);
    expect(await getSession({ headers: H() })).toBeNull();
    expect(sessionDelete).not.toHaveBeenCalled();
  });

  it("revokes and returns null when the session is idle past the timeout", async () => {
    authGetSession.mockResolvedValue(makeSession({ updatedAt: new Date(Date.now() - IDLE_MS - 1000) }));
    expect(await getSession({ headers: H() })).toBeNull();
    expect(sessionDelete).toHaveBeenCalledWith({ where: { token: "tok-1" } });
    // A revoked session must never be resurrected by the activity touch.
    expect(sessionUpdateMany).not.toHaveBeenCalled();
  });

  it("keeps a session idle just under the timeout and touches it", async () => {
    authGetSession.mockResolvedValue(makeSession({ updatedAt: new Date(Date.now() - IDLE_MS + 60_000) }));
    const s = await getSession({ headers: H() });
    expect(s?.user.id).toBe("user-1");
    expect(sessionDelete).not.toHaveBeenCalled();
    // Older than the touch throttle but not idle => one throttled activity write.
    expect(sessionUpdateMany).toHaveBeenCalledTimes(1);
  });

  it("treats a fresh session as live without any DB write", async () => {
    authGetSession.mockResolvedValue(makeSession({ updatedAt: new Date(Date.now() - 5_000) }));
    const s = await getSession({ headers: H() });
    expect(s).not.toBeNull();
    expect(sessionDelete).not.toHaveBeenCalled();
    expect(sessionUpdateMany).not.toHaveBeenCalled();
  });
});

describe("getSession — activity touch (throttled)", () => {
  it("bumps updatedAt when last activity is older than the throttle", async () => {
    authGetSession.mockResolvedValue(
      makeSession({ updatedAt: new Date(Date.now() - SESSION_TOUCH_THROTTLE_MS - 1000) }),
    );
    await getSession({ headers: H() });
    expect(sessionUpdateMany).toHaveBeenCalledTimes(1);
    expect(sessionUpdateMany).toHaveBeenCalledWith({
      where: { token: "tok-1" },
      data: { updatedAt: expect.any(Date) },
    });
  });

  it("does not write when activity is fresher than the throttle", async () => {
    authGetSession.mockResolvedValue(makeSession({ updatedAt: new Date(Date.now() - 30_000) }));
    await getSession({ headers: H() });
    expect(sessionUpdateMany).not.toHaveBeenCalled();
  });

  it("never touches in passive revalidation mode (touch: false)", async () => {
    // The SSE heartbeat revalidates every 30s — it must not keep an idle tab
    // alive, so the touch is skipped while idle enforcement still applies.
    authGetSession.mockResolvedValue(makeSession({ updatedAt: new Date(Date.now() - IDLE_MS / 2) }));
    const s = await getSession({ headers: H(), touch: false });
    expect(s).not.toBeNull();
    expect(sessionUpdateMany).not.toHaveBeenCalled();
    expect(sessionDelete).not.toHaveBeenCalled();
  });

  it("still enforces idle in passive mode", async () => {
    authGetSession.mockResolvedValue(makeSession({ updatedAt: new Date(Date.now() - IDLE_MS - 1000) }));
    expect(await getSession({ headers: H(), touch: false })).toBeNull();
    expect(sessionDelete).toHaveBeenCalled();
  });
});

describe("getSession — UA consistency", () => {
  it("flags a browser-family change", async () => {
    authGetSession.mockResolvedValue(makeSession());
    const s = await getSession({ headers: new Headers({ "user-agent": "firefox|windows" }) });
    expect(s?.uaChanged).toBe(true);
  });

  it("does not flag the original UA", async () => {
    authGetSession.mockResolvedValue(makeSession());
    const s = await getSession({ headers: H() });
    expect(s?.uaChanged).toBe(false);
  });

  it("does not flag when either side is missing", async () => {
    authGetSession.mockResolvedValue(makeSession({ userAgent: null }));
    const s = await getSession({ headers: new Headers() });
    expect(s?.uaChanged).toBe(false);
  });
});
