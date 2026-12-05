import { beforeEach, describe, expect, it, vi } from "vitest";

const { authGetSession, sessionDelete, sessionUpdateMany, envState } = vi.hoisted(() => ({
  authGetSession: vi.fn(),
  sessionDelete: vi.fn(),
  sessionUpdateMany: vi.fn(),
  envState: { devMfaBypass: false },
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
  env: { sessionIdleTimeout: 7200 },
  devMfaBypassEnabled: () => envState.devMfaBypass,
}));

vi.mock("@/server/businesses", () => ({
  getBusinessByOwnerIdOrDefault: vi.fn(),
}));

import {
  getSession,
  SESSION_TOUCH_THROTTLE_MS,
  sessionHasMfa,
  mfaPendingDestination,
  assertMfaVerifiedApi,
} from "@/server/session";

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
  envState.devMfaBypass = false;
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

describe("mandatory MFA gate", () => {
  it("treats only mfaVerified === true as satisfied", () => {
    expect(sessionHasMfa(makeSession() as never)).toBe(false);
    expect(sessionHasMfa(makeSession({ mfaVerified: false }) as never)).toBe(false);
    expect(sessionHasMfa(makeSession({ mfaVerified: true }) as never)).toBe(true);
  });

  it("sends never-enrolled users to enrolment and enrolled users to the challenge", () => {
    const base = makeSession();
    expect(mfaPendingDestination(base as never)).toBe("/auth/setup-2fa");
    expect(
      mfaPendingDestination({ ...base, user: { ...base.user, twoFactorEnabled: true } } as never),
    ).toBe("/auth/two-factor");
  });

  it("throws 403 with a destination from route handlers", () => {
    expect(() => assertMfaVerifiedApi(makeSession() as never)).toThrowError(
      expect.objectContaining({ status: 403, destination: "/auth/setup-2fa" }),
    );
    expect(() => assertMfaVerifiedApi(makeSession({ mfaVerified: true }) as never)).not.toThrow();
  });

  it("re-reads authoritatively when the cookie cache says pending", async () => {
    // First call = cached (stale: still pending); second = DB truth (verified).
    authGetSession
      .mockResolvedValueOnce(makeSession({ mfaVerified: false }))
      .mockResolvedValueOnce(makeSession({ mfaVerified: true }));

    const s = await getSession({ headers: H() });

    expect(s?.session.mfaVerified).toBe(true);
    expect(authGetSession).toHaveBeenCalledTimes(2);
    expect(authGetSession).toHaveBeenLastCalledWith({
      headers: expect.any(Headers),
      query: { disableCookieCache: true },
    });
  });

  it("never pays the extra read once the cache is verified", async () => {
    authGetSession.mockResolvedValue(makeSession({ mfaVerified: true }));
    await getSession({ headers: H() });
    expect(authGetSession).toHaveBeenCalledTimes(1);
  });

  it("treats a failed re-read as signed out (revoked session)", async () => {
    authGetSession
      .mockResolvedValueOnce(makeSession({ mfaVerified: false }))
      .mockResolvedValueOnce(null);
    expect(await getSession({ headers: H() })).toBeNull();
  });
});

describe("dev-only MFA bypass", () => {
  it("treats a pending session as verified when the bypass is on", () => {
    envState.devMfaBypass = true;
    expect(sessionHasMfa(makeSession() as never)).toBe(true);
    expect(() => assertMfaVerifiedApi(makeSession() as never)).not.toThrow();
  });

  it("skips the authoritative MFA re-read while bypassing", async () => {
    envState.devMfaBypass = true;
    authGetSession.mockResolvedValue(makeSession({ mfaVerified: false }));
    await getSession({ headers: H() });
    expect(authGetSession).toHaveBeenCalledTimes(1);
  });
});
