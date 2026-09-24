import { describe, it, expect } from "vitest";
import { buildTrustedOrigins } from "@/lib/trusted-origins";

describe("buildTrustedOrigins (BS-01)", () => {
  it("production trusts only the canonical APP_URL", () => {
    expect(buildTrustedOrigins("https://quotetotax.com", [], true)).toEqual([
      "https://quotetotax.com",
    ]);
  });

  it("production ignores dev extras even if they are passed in", () => {
    expect(
      buildTrustedOrigins(
        "https://quotetotax.com",
        ["https://192.168.1.10:3001", "http://192.168.1.10:3000"],
        true,
      ),
    ).toEqual(["https://quotetotax.com"]);
  });

  it("development adds the http:// twin of an https APP_URL (dev HTTPS proxy)", () => {
    expect(buildTrustedOrigins("https://localhost:3001", [], false)).toEqual([
      "https://localhost:3001",
      "http://localhost:3001",
    ]);
  });

  it("development includes LAN origins for mobile testing", () => {
    expect(
      buildTrustedOrigins("http://localhost:3000", ["https://192.168.1.10:3001"], false),
    ).toEqual([
      "http://localhost:3000",
      "https://192.168.1.10:3001",
    ]);
  });

  it("does not duplicate an http:// APP_URL in development", () => {
    expect(buildTrustedOrigins("http://localhost:3000", [], false)).toEqual([
      "http://localhost:3000",
    ]);
  });

  it("deduplicates entries", () => {
    expect(
      buildTrustedOrigins("https://app.test", ["https://app.test"], false),
    ).toEqual(["https://app.test", "http://app.test"]);
  });
});
