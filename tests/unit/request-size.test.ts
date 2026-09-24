import { describe, expect, it } from "vitest";
import { requireContentLength } from "@/server/api-utils";

// ---------------------------------------------------------------------------
// IV-04 — multipart pre-buffer guard: 411 when Content-Length is missing,
// 413 when it exceeds the route's cap, null when the request may proceed.
// ---------------------------------------------------------------------------

function reqWith(headers: Record<string, string>): { headers: Headers } {
  return { headers: new Headers(headers) };
}

describe("requireContentLength (IV-04)", () => {
  const MAX = 10 * 1024 * 1024; // 10 MB

  it("returns 411 when Content-Length is missing", () => {
    const res = requireContentLength(reqWith({}), MAX);
    expect(res).not.toBeNull();
    expect(res!.status).toBe(411);
  });

  it("returns 411 when Content-Length is empty", () => {
    const res = requireContentLength(reqWith({ "content-length": "" }), MAX);
    expect(res).not.toBeNull();
    expect(res!.status).toBe(411);
  });

  it("returns 413 when Content-Length exceeds the cap", () => {
    const res = requireContentLength(reqWith({ "content-length": String(MAX + 1) }), MAX);
    expect(res).not.toBeNull();
    expect(res!.status).toBe(413);
  });

  it("returns 413 for a non-numeric Content-Length", () => {
    const res = requireContentLength(reqWith({ "content-length": "abc" }), MAX);
    expect(res).not.toBeNull();
    expect(res!.status).toBe(413);
  });

  it("allows requests within the cap", () => {
    expect(requireContentLength(reqWith({ "content-length": "1024" }), MAX)).toBeNull();
    expect(requireContentLength(reqWith({ "content-length": String(MAX) }), MAX)).toBeNull();
  });
});
