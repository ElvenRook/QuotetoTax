import { describe, expect, it } from "vitest";
import { isHttpUrl, isPubliclyReachableUrl } from "@/lib/url";

describe("isHttpUrl", () => {
  it("accepts only absolute http(s) URLs", () => {
    expect(isHttpUrl("https://app.example.com/s/tok#pay")).toBe(true);
    expect(isHttpUrl("http://localhost:3000/s/tok")).toBe(true);
    expect(isHttpUrl("javascript:alert(1)")).toBe(false);
    expect(isHttpUrl("/relative")).toBe(false);
    expect(isHttpUrl(null)).toBe(false);
  });
});

describe("isPubliclyReachableUrl", () => {
  it("accepts public hostnames and addresses", () => {
    expect(isPubliclyReachableUrl("https://app.example.com/s/tok#pay")).toBe(true);
    expect(isPubliclyReachableUrl("https://203.0.113.10/s/tok")).toBe(true);
    expect(isPubliclyReachableUrl("https://8.8.8.8/s/tok")).toBe(true);
  });

  it("rejects loopback, LAN, link-local and local-only hosts", () => {
    for (const url of [
      "http://localhost:3000/s/tok#pay",
      "http://127.0.0.1:3000/s/tok",
      "http://[::1]:3000/s/tok",
      "http://0.0.0.0:3000/s/tok",
      "http://192.168.1.20:3000/s/tok",
      "http://10.0.0.5/s/tok",
      "http://172.16.0.5/s/tok",
      "http://172.31.255.1/s/tok",
      "http://169.254.10.1/s/tok",
      "http://myserver/s/tok",
      "http://my-printer.local/s/tok",
      "http://[fd12::1]/s/tok",
      "http://[fe80::1]/s/tok",
      "javascript:alert(1)",
      "",
      null,
    ]) {
      expect(isPubliclyReachableUrl(url), String(url)).toBe(false);
    }
  });
});
