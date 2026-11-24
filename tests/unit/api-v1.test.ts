/* eslint-disable @typescript-eslint/no-explicit-any -- JSON envelope bodies are intentionally loose */
import { describe, expect, it, vi } from "vitest";
import type { NextRequest } from "next/server";

// ---------------------------------------------------------------------------
// /api/v1 response contract — status codes, error codes, headers, rate limit.
// Route-level behaviour (auth, isolation, pagination) is covered by
// tests/integration/api-v1.test.ts.
// ---------------------------------------------------------------------------

vi.mock("@/server/db", () => ({ db: {} }));
vi.mock("@/server/audit", () => ({ writeAudit: vi.fn() }));
vi.mock("@/server/api-keys", () => ({
  validateApiKey: vi.fn().mockResolvedValue({ businessId: "biz-1", scopes: ["read:quotes"], keyId: "key-1" }),
}));

import {
  authenticateApiKey,
  requireScope,
  ApiKeyAuthError,
  v1Ok,
  v1Error,
  v1RateLimit,
  V1_RATE_LIMIT,
} from "@/app/api/v1/auth";
import { rateLimitCheck } from "@/server/rate-limit";

function req(headers: Record<string, string> = {}): NextRequest {
  return new Request("https://quotetotax.test/api/v1/clients", { headers }) as unknown as NextRequest;
}

async function json(res: Response): Promise<{ body: any; status: number; headers: Headers }> {
  return { body: await res.json(), status: res.status, headers: res.headers };
}

describe("requireScope — RFC 9110 status semantics", () => {
  it("returns 403 (not 401) with code insufficient_scope when a scope is missing", () => {
    try {
      requireScope(["read:invoices"], "read:quotes");
      expect.unreachable("should have thrown");
    } catch (e) {
      expect(e).toBeInstanceOf(ApiKeyAuthError);
      expect((e as ApiKeyAuthError).status).toBe(403);
      expect((e as ApiKeyAuthError).code).toBe("insufficient_scope");
    }
  });

  it("returns 403 for a wildcard scope (AP-05 removed super-scopes)", () => {
    try {
      requireScope(["*"], "read:quotes");
      expect.unreachable("should have thrown");
    } catch (e) {
      expect((e as ApiKeyAuthError).status).toBe(403);
    }
  });
});

describe("authenticateApiKey — 401 codes", () => {
  it("rejects a missing header with missing_authorization", async () => {
    await expect(authenticateApiKey(req())).rejects.toMatchObject({
      status: 401,
      code: "missing_authorization",
    });
  });

  it("rejects an empty bearer value with missing_authorization", async () => {
    await expect(authenticateApiKey(req({ authorization: "Bearer " }))).rejects.toMatchObject({
      status: 401,
      code: "missing_authorization",
    });
  });

  it("passes through the key metadata on success", async () => {
    await expect(authenticateApiKey(req({ authorization: "Bearer qm_live_abc" }))).resolves.toEqual({
      businessId: "biz-1",
      scopes: ["read:quotes"],
      keyId: "key-1",
    });
  });
});

describe("v1Ok / v1Error — headers and error envelope", () => {
  it("marks success responses as uncacheable", async () => {
    const res = v1Ok({ items: [] });
    const { body, headers } = await json(res);
    expect(headers.get("cache-control")).toBe("no-store");
    expect(body).toEqual({ data: { items: [] } });
  });

  it("carries a stable machine-readable code", async () => {
    const { body } = await json(v1Error("Client not found", 404));
    expect(body.error.code).toBe("not_found");
    expect(body.error.message).toBe("Client not found");
  });

  it("adds WWW-Authenticate for 401 per RFC 6750", async () => {
    const { headers } = await json(v1Error("Invalid or expired API key", 401, "invalid_api_key"));
    expect(headers.get("www-authenticate")).toBe('Bearer realm="quotetotax", error="invalid_token"');
    expect(headers.get("cache-control")).toBe("no-store");
  });

  it("uses the insufficient_scope challenge on 403", async () => {
    const { headers, body } = await json(v1Error("Insufficient scope. Required: read:quotes", 403, "insufficient_scope"));
    expect(headers.get("www-authenticate")).toBe('Bearer realm="quotetotax", error="insufficient_scope"');
    expect(body.error.code).toBe("insufficient_scope");
  });

  it("adds no WWW-Authenticate on 4xx that are not auth challenges", async () => {
    const { headers } = await json(v1Error("Too many requests. Please slow down.", 429, "rate_limited"));
    expect(headers.get("www-authenticate")).toBeNull();
  });
});

describe("v1RateLimit — per-key budget", () => {
  it("emits informational headers while under budget", () => {
    const keyId = `key-happy-${Math.random()}`;
    const out = v1RateLimit(keyId, req());
    expect("response" in out).toBe(false);
    const headers = (out as { headers: Record<string, string> }).headers;
    expect(headers["X-RateLimit-Limit"]).toBe(String(V1_RATE_LIMIT.limit));
    expect(Number(headers["X-RateLimit-Remaining"])).toBe(V1_RATE_LIMIT.limit - 1);
    expect(Number(headers["X-RateLimit-Reset"])).toBeGreaterThan(0);
  });

  it("returns a 429 with Retry-After once the window is exhausted", () => {
    const keyId = `key-exhausted-${Math.random()}`;
    // Consume the whole window directly (no HTTP round-trips needed).
    for (let i = 0; i < V1_RATE_LIMIT.limit; i++) {
      rateLimitCheck(`v1:${keyId}`, V1_RATE_LIMIT, { ip: null });
    }
    const out = v1RateLimit(keyId, req());
    expect("response" in out).toBe(true);
    const res = (out as { response: Response }).response;
    expect(res.status).toBe(429);
    expect(Number(res.headers.get("retry-after"))).toBeGreaterThan(0);
  });

  it("429 body uses the v1 error envelope with code rate_limited", async () => {
    const keyId = `key-envelope-${Math.random()}`;
    for (let i = 0; i < V1_RATE_LIMIT.limit; i++) {
      rateLimitCheck(`v1:${keyId}`, V1_RATE_LIMIT, { ip: null });
    }
    const out = v1RateLimit(keyId, req());
    const { body } = await json((out as { response: Response }).response);
    expect(body.error.code).toBe("rate_limited");
  });

  it("rate limits per key, not globally", () => {
    const a = `key-a-${Math.random()}`;
    const b = `key-b-${Math.random()}`;
    for (let i = 0; i < V1_RATE_LIMIT.limit; i++) {
      rateLimitCheck(`v1:${a}`, V1_RATE_LIMIT, { ip: null });
    }
    expect("response" in v1RateLimit(a, req())).toBe(true);
    expect("response" in v1RateLimit(b, req())).toBe(false);
  });
});
