import { describe, expect, it, vi, beforeEach } from "vitest";

// ---------------------------------------------------------------------------
// F-4: durable (Postgres) inbound-webhook dedup — claim / duplicate / release,
// plus F-3: withTimeout 504 helper.
// ---------------------------------------------------------------------------

const state = vi.hoisted(() => ({
  rows: new Map<string, { id: string; source: string }>(),
  failCreateWith: null as null | { code: string },
  failCreateOnce: false,
  deleteManyCalls: 0,
}));

vi.mock("@/server/db", () => ({
  db: {
    processedWebhookEvent: {
      create: async ({ data }: { data: { id: string; source: string } }) => {
        if (state.failCreateWith) {
          const err = new Error("db down") as Error & { code?: string };
          err.code = state.failCreateWith.code;
          if (state.failCreateOnce) state.failCreateWith = null;
          throw err;
        }
        if (state.rows.has(data.id)) {
          const err = new Error("Unique constraint failed") as Error & { code?: string };
          err.code = "P2002";
          throw err;
        }
        state.rows.set(data.id, { id: data.id, source: data.source });
        return data;
      },
      delete: async ({ where }: { where: { id: string } }) => {
        if (!state.rows.delete(where.id)) {
          const err = new Error("Record not found") as Error & { code?: string };
          err.code = "P2025";
          throw err;
        }
        return where;
      },
      deleteMany: async () => {
        state.deleteManyCalls += 1;
        return { count: 0 };
      },
    },
  },
}));

import { claimEvent, releaseEvent } from "@/server/webhook-dedupe";
import { withTimeout } from "@/server/api-utils";

beforeEach(() => {
  state.rows.clear();
  state.failCreateWith = null;
  state.failCreateOnce = false;
});

describe("claimEvent / releaseEvent (F-4)", () => {
  it("claims an event id once — the second claim is a duplicate", async () => {
    expect(await claimEvent("stripe", "evt_1")).toBe(true);
    expect(await claimEvent("stripe", "evt_1")).toBe(false);
    expect(state.rows.has("stripe:evt_1")).toBe(true);
  });

  it("scopes claims per source", async () => {
    expect(await claimEvent("stripe", "shared-id")).toBe(true);
    expect(await claimEvent("resend", "shared-id")).toBe(true);
    expect(await claimEvent("email", "shared-id")).toBe(true);
  });

  it("release gives the id back so a provider retry can reprocess (WH-01)", async () => {
    expect(await claimEvent("stripe", "evt_retry")).toBe(true);
    await releaseEvent("stripe", "evt_retry"); // simulated processing failure
    expect(await claimEvent("stripe", "evt_retry")).toBe(true);
  });

  it("release of an unknown id is a no-op", async () => {
    await expect(releaseEvent("stripe", "never-claimed")).resolves.toBeUndefined();
  });

  it("treats a P2002 unique violation as a duplicate, not an error", async () => {
    state.failCreateWith = { code: "P2002" };
    state.failCreateOnce = true;
    expect(await claimEvent("stripe", "evt_p2002")).toBe(false);
    // Once the (simulated) race is over, the id claims normally.
    expect(await claimEvent("stripe", "evt_p2002")).toBe(true);
  });

  it("rethrows unexpected DB errors instead of swallowing them", async () => {
    state.failCreateWith = { code: "P1001" };
    await expect(claimEvent("stripe", "evt_boom")).rejects.toThrow("db down");
    state.failCreateWith = null;
  });

  it("prunes expired rows opportunistically (throttled to once/process)", async () => {
    const before = state.deleteManyCalls;
    await claimEvent("stripe", "evt_a");
    const afterFirst = state.deleteManyCalls;
    await claimEvent("stripe", "evt_b");
    expect(state.deleteManyCalls).toBe(afterFirst); // throttle — no second sweep
    expect(afterFirst - before).toBeLessThanOrEqual(1); // at most one sweep
  });
});

describe("withTimeout (F-3)", () => {
  it("passes through a value when the promise settles in time", async () => {
    await expect(withTimeout(Promise.resolve("ok"), 1000)).resolves.toBe("ok");
  });

  it("passes through a rejection when the promise fails first", async () => {
    await expect(withTimeout(Promise.reject(new Error("inner")), 1000)).rejects.toThrow("inner");
  });

  it("rejects with a 504 ApiError when the promise hangs", async () => {
    const hung = new Promise(() => undefined);
    await expect(withTimeout(hung, 5, "Webhook processing timed out")).rejects.toMatchObject({
      name: "ApiError",
      status: 504,
      message: "Webhook processing timed out",
    });
  });
});
