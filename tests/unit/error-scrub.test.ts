import { describe, it, expect } from "vitest";
import { scrubErrorEvent, stripUrlQuery } from "@/lib/error-scrub";

describe("stripUrlQuery", () => {
  it("removes query and fragment", () => {
    expect(stripUrlQuery("/auth/reset-password?token=abc123&foo=1")).toBe("/auth/reset-password");
    expect(stripUrlQuery("/auth/reset-password?token=abc#frag")).toBe("/auth/reset-password");
    expect(stripUrlQuery("https://quotetotax.com/invoices?sort=1")).toBe("https://quotetotax.com/invoices");
  });

  it("leaves clean URLs untouched", () => {
    expect(stripUrlQuery("/dashboard")).toBe("/dashboard");
    expect(stripUrlQuery("https://quotetotax.com/invoices")).toBe("https://quotetotax.com/invoices");
  });
});

describe("scrubErrorEvent", () => {
  it("strips query strings from request.url, transaction, extra.url and breadcrumbs", () => {
    const event = {
      request: { url: "https://quotetotax.com/auth/reset-password?token=SECRET" },
      transaction: "GET /auth/reset-password?token=SECRET",
      extra: { url: "https://quotetotax.com/s/sharetok?x=1" },
      breadcrumbs: [
        { data: { url: "/api/portal/auth/request-link?magic=SECRET" } },
        { data: { url: "/dashboard" } },
        { data: { url: "not-a-url" } },
      ],
    };

    const out = scrubErrorEvent(event);

    expect(out.request.url).toBe("https://quotetotax.com/auth/reset-password");
    expect(out.transaction).toBe("GET /auth/reset-password");
    expect(out.extra.url).toBe("https://quotetotax.com/s/sharetok");
    expect(out.breadcrumbs[0]?.data.url).toBe("/api/portal/auth/request-link");
    expect(out.breadcrumbs[1]?.data.url).toBe("/dashboard");
    expect(out.breadcrumbs[2]?.data.url).toBe("not-a-url");
  });

  it("returns the same object and does not touch non-url values", () => {
    const event = { message: "boom?not=a.query-but-kept" };
    const out = scrubErrorEvent(event);
    expect(out).toBe(event);
    expect(out.message).toBe("boom?not=a.query-but-kept");
  });

  it("survives minimal/absent optional fields", () => {
    expect(() => scrubErrorEvent({ message: "plain" })).not.toThrow();
    expect(() => scrubErrorEvent({ breadcrumbs: null })).not.toThrow();
    expect(() => scrubErrorEvent({ request: {}, extra: {} })).not.toThrow();
  });
});
