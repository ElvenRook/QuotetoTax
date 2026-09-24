import { describe, expect, it, vi, beforeEach } from "vitest";
import { requireScope, ApiKeyAuthError } from "@/app/api/v1/auth";

// ---------------------------------------------------------------------------
// AP-05 — API key scope allowlist + requireScope (no wildcard)
// ---------------------------------------------------------------------------

const dbMock = vi.hoisted(() => ({
  apiKey: {
    create: vi.fn(),
    findUnique: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn().mockResolvedValue([]),
    update: vi.fn(),
    delete: vi.fn(),
  },
}));

vi.mock("@/server/db", () => ({ db: dbMock }));
vi.mock("@/lib/log", () => ({ log: vi.fn() }));

import { createApiKey } from "@/server/api-keys";

describe("AP-05 — API key scopes", () => {
  beforeEach(() => {
    dbMock.apiKey.create.mockReset();
  });

  describe("requireScope", () => {
    it("passes when the exact scope is present", () => {
      expect(() => requireScope(["read:quotes"], "read:quotes")).not.toThrow();
    });

    it("fails when the scope is missing", () => {
      expect(() => requireScope(["read:invoices"], "read:quotes")).toThrow(ApiKeyAuthError);
    });

    it("does NOT honour wildcard * (removed in AP-05)", () => {
      expect(() => requireScope(["*"], "read:quotes")).toThrow(ApiKeyAuthError);
    });

    it("does not treat a prefix as a match", () => {
      expect(() => requireScope(["read:quotes:extra"], "read:quotes")).toThrow(ApiKeyAuthError);
      expect(() => requireScope(["read"], "read:quotes")).toThrow(ApiKeyAuthError);
    });

    it("fails on empty scope list", () => {
      expect(() => requireScope([], "read:quotes")).toThrow(ApiKeyAuthError);
    });
  });

  describe("createApiKey scope allowlist", () => {
    it("accepts allowlisted scopes", async () => {
      dbMock.apiKey.create.mockResolvedValue({
        id: "key_1",
        businessId: "biz-1",
        name: "ci",
        keyPrefix: "qm_live_abcd",
        scopes: JSON.stringify(["read:quotes"]),
        expiresAt: null,
        revokedAt: null,
        createdAt: new Date(),
        lastUsedAt: null,
      });

      const { key, apiKey } = await createApiKey("biz-1", "ci", ["read:quotes"]);
      expect(key.startsWith("qm_live_")).toBe(true);
      expect(apiKey.scopes).toEqual(["read:quotes"]);
      expect(dbMock.apiKey.create).toHaveBeenCalled();
    });

    it("rejects free-form scope strings", async () => {
      await expect(
        createApiKey("biz-1", "ci", ["not-a-real-scope"]),
      ).rejects.toThrow(/Invalid API key scope/);
      expect(dbMock.apiKey.create).not.toHaveBeenCalled();
    });

    it("rejects wildcard * scope", async () => {
      await expect(
        createApiKey("biz-1", "ci", ["*"]),
      ).rejects.toThrow(/Invalid API key scope/);
      expect(dbMock.apiKey.create).not.toHaveBeenCalled();
    });

    it("rejects an array mixing valid and invalid scopes", async () => {
      await expect(
        createApiKey("biz-1", "ci", ["read:quotes", "admin:everything"]),
      ).rejects.toThrow(/Invalid API key scope/);
    });

    it("rejects empty scope list", async () => {
      await expect(createApiKey("biz-1", "ci", [])).rejects.toThrow(/At least one scope/);
    });

    it("rejects empty name", async () => {
      await expect(createApiKey("biz-1", "  ", ["read:quotes"])).rejects.toThrow(/name is required/);
    });
  });
});
