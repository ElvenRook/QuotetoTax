/**
 * SSRF guard for user-supplied mail hosts (Settings → Email).
 *
 * `isPrivateAddress` is the pure classifier; `assertValidMailHostname` adds the
 * syntax rules; `resolveMailHost` combines both with DNS. A regression here
 * would let a business admin probe the private network through SMTP/IMAP.
 */
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import {
  assertValidMailHostname,
  isPrivateAddress,
} from "@/server/network-guard";

describe("isPrivateAddress", () => {
  it("flags loopback, private, CGNAT and link-local IPv4", () => {
    for (const address of [
      "127.0.0.1",
      "127.255.255.254",
      "0.0.0.0",
      "10.0.0.1",
      "10.255.255.255",
      "172.16.0.1",
      "172.31.255.255",
      "192.168.1.10",
      "100.64.0.1",
      "100.127.255.255",
      "169.254.169.254",
      "224.0.0.1",
      "255.255.255.255",
    ]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
  });

  it("allows public IPv4", () => {
    for (const address of ["8.8.8.8", "1.1.1.1", "20.0.0.1", "172.32.0.1", "100.63.255.255"]) {
      expect(isPrivateAddress(address), address).toBe(false);
    }
  });

  it("flags loopback, ULA, link-local and multicast IPv6", () => {
    for (const address of ["::1", "::", "fd00::1", "fc00::1", "fe80::1", "ff02::1", "64:ff9b::1"]) {
      expect(isPrivateAddress(address), address).toBe(true);
    }
  });

  it("allows public IPv6", () => {
    expect(isPrivateAddress("2606:4700:4700::1111")).toBe(false);
    expect(isPrivateAddress("2001:4860:4860::8888")).toBe(false);
  });

  it("unwraps IPv4-mapped IPv6 addresses", () => {
    expect(isPrivateAddress("::ffff:10.0.0.1")).toBe(true);
    expect(isPrivateAddress("::ffff:8.8.8.8")).toBe(false);
  });

  it("treats unparseable input as unsafe", () => {
    expect(isPrivateAddress("not-an-ip")).toBe(true);
  });
});

describe("assertValidMailHostname", () => {
  it("accepts and normalises a normal host name", () => {
    expect(assertValidMailHostname(" SMTP.Example.COM. ")).toBe("smtp.example.com");
  });

  it("strips IPv6 brackets", () => {
    expect(assertValidMailHostname("[2606:4700:4700::1111]")).toBe("2606:4700:4700::1111");
  });

  it("rejects URLs, paths, credentials and whitespace", () => {
    for (const value of ["https://smtp.example.com", "smtp.example.com/smtp", "user:pass@smtp.example.com", "smtp example.com"]) {
      expect(() => assertValidMailHostname(value), value).toThrow();
    }
  });

  it("rejects malformed labels", () => {
    for (const value of ["-smtp.example.com", "smtp-.example.com", "smtp..example.com", "smtp_.example.com"]) {
      expect(() => assertValidMailHostname(value), value).toThrow();
    }
  });

  it("blocks private IPs unless private ranges are allowed", () => {
    expect(() => assertValidMailHostname("127.0.0.1")).toThrow();
    expect(assertValidMailHostname("127.0.0.1", { allowPrivate: true })).toBe("127.0.0.1");
  });

  it("always blocks link-local/metadata, even when private ranges are allowed", () => {
    for (const address of ["169.254.169.254", "fd00:ec2::254", "0.0.0.0"]) {
      expect(() => assertValidMailHostname(address, { allowPrivate: true }), address).toThrow();
    }
  });

  it("rejects single-label hosts (intranet search domains) unless private is allowed", () => {
    expect(() => assertValidMailHostname("mailserver")).toThrow();
    expect(assertValidMailHostname("mailserver", { allowPrivate: true })).toBe("mailserver");
  });

  it("rejects empty input", () => {
    expect(() => assertValidMailHostname("   ")).toThrow();
  });
});
