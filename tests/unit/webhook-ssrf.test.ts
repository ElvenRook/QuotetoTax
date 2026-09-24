import { describe, expect, it, vi, beforeEach } from "vitest";
import { ApiError } from "@/server/errors";

// ---------------------------------------------------------------------------
// Mocks — hoisted before imports
// ---------------------------------------------------------------------------

const dbMock = vi.hoisted(() => ({
  webhookSubscription: {
    findFirst: vi.fn(),
    findMany: vi.fn().mockResolvedValue([]),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn(),
  },
  webhookDelivery: {
    create: vi.fn(),
    update: vi.fn(),
    deleteMany: vi.fn(),
    findFirst: vi.fn(),
    findMany: vi.fn().mockResolvedValue([]),
  },
}));

vi.mock("@/server/db", () => ({ db: dbMock }));
vi.mock("@/lib/log", () => ({ log: vi.fn() }));

// dns lookup mock — controlled per test
const lookupMock = vi.hoisted(() => vi.fn());
vi.mock("node:dns/promises", () => ({
  lookup: (...args: unknown[]) => lookupMock(...args),
}));

import {
  assertSafeWebhookUrl,
  assertSafeWebhookUrlResolved,
  isWebhookUrlSafe,
  createWebhookSubscription,
  updateWebhookSubscription,
  WEBHOOK_EVENTS,
} from "@/server/webhooks";

describe("AP-01/AP-06 — webhook SSRF validator (shared create/update/dispatch)", () => {
  beforeEach(() => {
    dbMock.webhookSubscription.findFirst.mockReset();
    dbMock.webhookSubscription.create.mockReset();
    dbMock.webhookSubscription.update.mockReset();
    lookupMock.mockReset();
    lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  });

  describe("assertSafeWebhookUrl (sync hostname check)", () => {
    it("accepts a public HTTPS URL", () => {
      const u = assertSafeWebhookUrl("https://hooks.example.com/hook");
      expect(u.protocol).toBe("https:");
    });

    it("rejects non-HTTPS schemes", () => {
      expect(() => assertSafeWebhookUrl("http://example.com")).toThrow(ApiError);
      expect(() => assertSafeWebhookUrl("ftp://example.com")).toThrow(ApiError);
    });

    it("rejects loopback and private IPv4 forms", () => {
      const bad = [
        "https://localhost/hook",
        "https://127.0.0.1/hook",
        "https://127.1/hook",
        "https://10.0.0.1/hook",
        "https://172.16.0.1/hook",
        "https://172.31.255.255/hook",
        "https://192.168.1.1/hook",
        "https://169.254.169.254/latest/meta-data/",
        "https://0.0.0.0/hook",
        "https://100.64.0.1/hook",
        "https://2130706433/hook", // decimal 127.0.0.1
      ];
      for (const url of bad) {
        expect(() => assertSafeWebhookUrl(url), url).toThrow(ApiError);
      }
    });

    it("rejects private/IPv6 and internal suffixes", () => {
      const bad = [
        "https://[::1]/hook",
        "https://[fc00::1]/hook",
        "https://[fe80::1]/hook",
        "https://metadata.internal/hook",
        "https://printer.local/hook",
        "https://foo.localhost/hook",
      ];
      for (const url of bad) {
        expect(() => assertSafeWebhookUrl(url), url).toThrow(ApiError);
      }
    });

    it("rejects malformed URLs", () => {
      expect(() => assertSafeWebhookUrl("not-a-url")).toThrow(ApiError);
      expect(() => assertSafeWebhookUrl("")).toThrow(ApiError);
    });

    it("isWebhookUrlSafe mirrors assertSafeWebhookUrl", () => {
      expect(isWebhookUrlSafe("https://example.com/x")).toBe(true);
      expect(isWebhookUrlSafe("http://example.com/x")).toBe(false);
      expect(isWebhookUrlSafe("https://127.0.0.1/x")).toBe(false);
    });
  });

  describe("assertSafeWebhookUrlResolved (dispatch-time DNS check)", () => {
    it("accepts when DNS resolves to a public address", async () => {
      lookupMock.mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
      await expect(
        assertSafeWebhookUrlResolved("https://hooks.example.com/hook"),
      ).resolves.toBeInstanceOf(URL);
    });

    it("rejects when DNS resolves to a private address (rebinding)", async () => {
      lookupMock.mockResolvedValue([{ address: "10.0.0.5", family: 4 }]);
      await expect(
        assertSafeWebhookUrlResolved("https://evil.example.com/hook"),
      ).rejects.toThrow(ApiError);
    });

    it("rejects when any of multiple addresses is private", async () => {
      lookupMock.mockResolvedValue([
        { address: "93.184.216.34", family: 4 },
        { address: "192.168.1.1", family: 4 },
      ]);
      await expect(
        assertSafeWebhookUrlResolved("https://dual.example.com/hook"),
      ).rejects.toThrow(ApiError);
    });

    it("fails closed when DNS lookup throws", async () => {
      lookupMock.mockRejectedValue(new Error("ENOTFOUND"));
      await expect(
        assertSafeWebhookUrlResolved("https://gone.example.com/hook"),
      ).rejects.toThrow(ApiError);
    });

    it("skips DNS for literal public IPs", async () => {
      await expect(
        assertSafeWebhookUrlResolved("https://93.184.216.34/hook"),
      ).resolves.toBeInstanceOf(URL);
      expect(lookupMock).not.toHaveBeenCalled();
    });
  });

  describe("createWebhookSubscription uses shared validator", () => {
    it("rejects private URL (same as update)", async () => {
      await expect(
        createWebhookSubscription("biz-1", "http://127.0.0.1/hook", ["client.created"]),
      ).rejects.toThrow(ApiError);
      expect(dbMock.webhookSubscription.create).not.toHaveBeenCalled();
    });

    it("creates a public HTTPS webhook", async () => {
      dbMock.webhookSubscription.create.mockResolvedValue({
        id: "wh_1",
        businessId: "biz-1",
        url: "https://hooks.example.com/hook",
        events: JSON.stringify(["client.created"]),
        enabled: true,
        createdAt: new Date(),
        lastTriggeredAt: null,
      });
      const result = await createWebhookSubscription(
        "biz-1",
        "https://hooks.example.com/hook",
        ["client.created"],
      );
      expect(result.id).toBe("wh_1");
      expect(dbMock.webhookSubscription.create).toHaveBeenCalled();
    });

    it("rejects unknown event types", async () => {
      await expect(
        createWebhookSubscription("biz-1", "https://hooks.example.com/x", ["nope.event"]),
      ).rejects.toThrow(/Invalid event types/);
    });
  });

  describe("updateWebhookSubscription validates URL (AP-01 regression)", () => {
    it("rejects private/http URL on update", async () => {
      dbMock.webhookSubscription.findFirst.mockResolvedValue({
        id: "wh_1",
        businessId: "biz-1",
        url: "https://old.example.com/hook",
        events: "[]",
        enabled: true,
        createdAt: new Date(),
        lastTriggeredAt: null,
      });

      await expect(
        updateWebhookSubscription("biz-1", "wh_1", { url: "http://169.254.169.254/" }),
      ).rejects.toThrow(ApiError);
      expect(dbMock.webhookSubscription.update).not.toHaveBeenCalled();
    });

    it("rejects non-HTTPS scheme on update", async () => {
      dbMock.webhookSubscription.findFirst.mockResolvedValue({
        id: "wh_1",
        businessId: "biz-1",
        url: "https://old.example.com/hook",
        events: "[]",
        enabled: true,
        createdAt: new Date(),
        lastTriggeredAt: null,
      });

      await expect(
        updateWebhookSubscription("biz-1", "wh_1", { url: "http://example.com/hook" }),
      ).rejects.toThrow(/HTTPS/);
    });

    it("accepts a safe URL update", async () => {
      const row = {
        id: "wh_1",
        businessId: "biz-1",
        url: "https://old.example.com/hook",
        events: "[]",
        enabled: true,
        createdAt: new Date(),
        lastTriggeredAt: null,
      };
      dbMock.webhookSubscription.findFirst.mockResolvedValue(row);
      dbMock.webhookSubscription.update.mockResolvedValue({
        ...row,
        url: "https://new.example.com/hook",
      });

      const result = await updateWebhookSubscription("biz-1", "wh_1", {
        url: "https://new.example.com/hook",
      });
      expect(result.url).toBe("https://new.example.com/hook");
      expect(dbMock.webhookSubscription.update).toHaveBeenCalled();
    });

    it("allows update without url (events/enabled only)", async () => {
      const row = {
        id: "wh_1",
        businessId: "biz-1",
        url: "https://old.example.com/hook",
        events: JSON.stringify(["client.created"]),
        enabled: true,
        createdAt: new Date(),
        lastTriggeredAt: null,
      };
      dbMock.webhookSubscription.findFirst.mockResolvedValue(row);
      dbMock.webhookSubscription.update.mockResolvedValue({ ...row, enabled: false });

      await updateWebhookSubscription("biz-1", "wh_1", { enabled: false });
      expect(dbMock.webhookSubscription.update).toHaveBeenCalled();
    });

    it("still validates event types on update", async () => {
      dbMock.webhookSubscription.findFirst.mockResolvedValue({
        id: "wh_1",
        businessId: "biz-1",
        url: "https://old.example.com/hook",
        events: "[]",
        enabled: true,
        createdAt: new Date(),
        lastTriggeredAt: null,
      });

      await expect(
        updateWebhookSubscription("biz-1", "wh_1", { events: ["not.an.event"] }),
      ).rejects.toThrow(/Invalid event types/);
    });

    it("404s when subscription belongs to another tenant", async () => {
      dbMock.webhookSubscription.findFirst.mockResolvedValue(null);
      await expect(
        updateWebhookSubscription("biz-other", "wh_1", { enabled: false }),
      ).rejects.toThrow(/not found/);
    });
  });

  it("WEBHOOK_EVENTS catalog unchanged (sanity)", () => {
    expect(Object.keys(WEBHOOK_EVENTS)).toContain("client.created");
    expect(Object.keys(WEBHOOK_EVENTS)).toContain("invoice.paid");
  });
});
