import { describe, it, expect, vi } from "vitest";
import { log } from "@/lib/log";

function parseLast(spy: ReturnType<typeof vi.spyOn>): Record<string, unknown> {
  const line = spy.mock.calls[0]?.[0];
  expect(typeof line).toBe("string");
  return JSON.parse(line as string) as Record<string, unknown>;
}

describe("log field redaction (audit S-07)", () => {
  it("redacts secret-shaped field keys", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    log("info", "test.redaction", {
      password: "hunter2",
      token: "tok_123",
      secret: "s3cr3t",
      apiKey: "re_live_xxx",
      api_key: "sk-abc",
      authorization: "Bearer x",
      cookie: "qtt=1",
      credential: "cred",
      resetToken: "rt",
      clientSecret: "cs",
    });

    const entry = parseLast(spy);
    for (const k of [
      "password",
      "token",
      "secret",
      "apiKey",
      "api_key",
      "authorization",
      "cookie",
      "credential",
      "resetToken",
      "clientSecret",
    ]) {
      expect(entry[k]).toBe("[redacted]");
    }
  });

  it("keeps normal fields (ids, paths, documented email fields)", () => {
    const spy = vi.spyOn(console, "log").mockImplementation(() => {});
    log("info", "test.keep", {
      userId: "u1",
      email: "person@example.com",
      path: "/api/quotes",
      apiKeyId: "key_123",
      scopes: ["send"],
      status: "delivered",
    });

    const entry = parseLast(spy);
    expect(entry.context).toBe("test.keep");
    expect(entry.level).toBe("info");
    expect(typeof entry.ts).toBe("string");
    expect(entry.email).toBe("person@example.com");
    expect(entry.userId).toBe("u1");
    expect(entry.apiKeyId).toBe("key_123");
    expect(entry.scopes).toEqual(["send"]);
  });

  it("routes by level (error -> console.error, warn -> console.warn)", () => {
    const errSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    const infoSpy = vi.spyOn(console, "log").mockImplementation(() => {});

    log("error", "ctx", { err: "x" });
    log("warn", "ctx", {});
    log("info", "ctx", {});

    expect(errSpy).toHaveBeenCalledTimes(1);
    expect(warnSpy).toHaveBeenCalledTimes(1);
    expect(infoSpy).toHaveBeenCalledTimes(1);
  });
});
