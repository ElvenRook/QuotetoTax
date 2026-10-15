import { describe, expect, it } from "vitest";
import {
  isCacheableResponse,
  isEventStream,
  runtimeCacheName,
  cacheLookupOrder,
  PWA_SHELL_CACHE,
  PWA_OFFLINE_URL,
} from "@/lib/pwa";

describe("PWA cache scoping", () => {
  it("scopes the runtime cache to the user id, and caches nothing when signed out", () => {
    expect(runtimeCacheName("user_abc123")).toBe("qtt-runtime-user_abc123-v1");
    // No shared anon bucket — null means do not cache pages at all.
    expect(runtimeCacheName(null)).toBeNull();
    expect(runtimeCacheName("")).toBeNull();
  });

  it("refuses hostile user ids instead of building a weird cache name", () => {
    expect(runtimeCacheName("../../evil")).toBeNull();
    expect(runtimeCacheName("a".repeat(65))).toBeNull();
    expect(runtimeCacheName("id with spaces")).toBeNull();
  });

  it("never caches auth or portal surfaces", () => {
    const url = (p: string) => new URL(p, "https://qtt.example");
    expect(isCacheableResponse("GET", url("/auth/signin"), true, 200)).toBe(false);
    expect(isCacheableResponse("GET", url("/api/auth/get-session"), true, 200)).toBe(false);
    expect(isCacheableResponse("GET", url("/portal"), true, 200)).toBe(false);
    expect(isCacheableResponse("GET", url("/portal/quotes/abc"), true, 200)).toBe(false);
    expect(isCacheableResponse("GET", url(PWA_OFFLINE_URL), true, 200)).toBe(false);
  });

  it("caches same-origin app reads and assets", () => {
    const url = (p: string) => new URL(p, "https://qtt.example");
    expect(isCacheableResponse("GET", url("/clients"), true, 200)).toBe(true);
    expect(isCacheableResponse("GET", url("/api/clients"), true, 200)).toBe(true);
    expect(isCacheableResponse("GET", url("/_next/static/chunk.js"), true, 200)).toBe(true);
  });

  it("refuses non-GET, cross-origin and error responses", () => {
    expect(
      isCacheableResponse("POST", new URL("/api/clients", "https://qtt.example"), true, 200),
    ).toBe(false);
    expect(
      isCacheableResponse("GET", new URL("https://evil.example/clients"), false, 200),
    ).toBe(false);
    expect(
      isCacheableResponse("GET", new URL("/clients", "https://qtt.example"), true, 500),
    ).toBe(false);
  });

  it("never caches SSE / infinite streams (realtime /api/events)", () => {
    // The realtime sync fetches /api/events with Accept: text/event-stream
    // and streams forever — caching it stalls the SW response pipeline.
    expect(isEventStream("text/event-stream", null)).toBe(true);
    expect(isEventStream(null, "text/event-stream; charset=utf-8")).toBe(true);
    expect(isEventStream("application/json", "application/json")).toBe(false);
    expect(
      isCacheableResponse(
        "GET",
        new URL("/api/events", "https://qtt.example"),
        true,
        200,
        "text/event-stream",
      ),
    ).toBe(false);
    expect(
      isCacheableResponse(
        "GET",
        new URL("/api/clients", "https://qtt.example"),
        true,
        200,
        "application/json",
      ),
    ).toBe(true);
  });

  it("looks up runtime cache before shell cache", () => {
    expect(cacheLookupOrder("qtt-runtime-u1-v1", PWA_SHELL_CACHE)).toEqual([
      "qtt-runtime-u1-v1",
      PWA_SHELL_CACHE,
    ]);
  });
});
