import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Drift guard: the published API docs (/docs/api), the OpenAPI spec
 * (/api/openapi.json) and the actual /api/v1 routes must agree.
 *
 * Everything renders from src/lib/api-reference.ts, so this suite checks the
 * spec module against the real route handlers — add a route/param/scope and
 * forget the docs, and this fails.
 */

const ROOT = process.cwd();

function read(...parts: string[]): string {
  return fs.readFileSync(path.join(ROOT, ...parts), "utf8");
}

function v1RouteFiles(): string[] {
  const dir = path.join(ROOT, "src", "app", "api", "v1");
  const out: string[] = [];
  const walk = (d: string) => {
    for (const entry of fs.readdirSync(d, { withFileTypes: true })) {
      const full = path.join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "route.ts") out.push(full);
    }
  };
  walk(dir);
  return out;
}

const spec = await import("@/lib/api-reference");

/** Derive a route's URL template from its file path (cross-platform). */
function routePathFor(file: string): string {
  const rel = path.relative(path.join(ROOT, "src", "app", "api"), file);
  return (
    "/api/" +
    rel
      .replace(/[/\\]route\.ts$/, "")
      .split(path.sep)
      .map((seg) => (seg.startsWith("[") && seg.endsWith("]") ? `{${seg.slice(1, -1)}}` : seg))
      .join("/")
  );
}

describe("api-reference covers the real routes", () => {
  const routes = v1RouteFiles();

  it("finds the v1 routes (scanner sanity)", () => {
    expect(routes.length).toBeGreaterThanOrEqual(5); // health, clients, clients/[id], quotations, invoices
  });

  it("documents every v1 GET endpoint", () => {
    const documented = new Set(spec.API_ENDPOINTS.map((e) => e.path));
    const missing: string[] = [];
    for (const file of routes) {
      const src = fs.readFileSync(file, "utf8");
      if (!/export async function GET/.test(src)) continue;
      const routePath = routePathFor(file);
      if (!documented.has(routePath)) missing.push(routePath);
    }
    expect(missing, "routes missing from src/lib/api-reference.ts").toEqual([]);
  });

  it("documents every scope the routes enforce", () => {
    const documented = new Set<string>(
      spec.API_ENDPOINTS.flatMap((e) => (e.scope ? [e.scope as string] : [])),
    );
    const enforced = new Set<string>();
    for (const file of routes) {
      const src = fs.readFileSync(file, "utf8");
      for (const m of src.matchAll(/requireScope\(\s*scopes\s*,\s*"([^"]+)"/g)) enforced.add(m[1]);
    }
    expect([...enforced].filter((s) => !documented.has(s))).toEqual([]);
    expect([...documented].filter((s) => !enforced.has(s))).toEqual([]);
  });

  it("documents every query parameter the routes read", () => {
    for (const file of routes) {
      const src = fs.readFileSync(file, "utf8");
      const routePath = routePathFor(file);
      const endpoint = spec.API_ENDPOINTS.find((e) => e.path === routePath);
      if (!endpoint) continue; // covered by the test above
      const documented = new Set(endpoint.params.filter((p) => p.in === "query").map((p) => p.name));
      const read = [...src.matchAll(/searchParams\.get\("([^"]+)"\)/g)].map((m) => m[1]);
      const missing = read.filter((p) => !documented.has(p));
      expect(missing, `${routePath}: params missing from the docs`).toEqual([]);
    }
  });

  it("rate limits in the docs match the enforced V1_RATE_LIMIT", async () => {
    const auth = await import("@/app/api/v1/auth");
    expect(spec.API_RATE_LIMIT.limit).toBe(auth.V1_RATE_LIMIT.limit);
    expect(spec.API_RATE_LIMIT.windowSeconds).toBe(auth.V1_RATE_LIMIT.windowMs / 1000);
  });

  it("page limits in the docs match the routes' clamps", () => {
    for (const file of routes) {
      const src = fs.readFileSync(file, "utf8");
      const m = src.match(/Math\.min\(parseInt\([^)]*?\),\s*(\d+)\)/);
      if (m) expect(spec.MAX_PAGE_LIMIT).toBe(Number(m[1]));
      const dflt = src.match(/\?\?\s*"(\d+)"/);
      if (dflt && src.includes("searchParams")) expect(spec.DEFAULT_PAGE_LIMIT).toBe(Number(dflt[1]));
    }
  });

  it("scope allowlist matches the route schema enum", async () => {
    const routeSrc = read("src", "app", "api", "api-keys", "route.ts");
    expect(routeSrc).toContain('import { API_KEY_SCOPES } from "@/lib/api-reference"');
    // AP-05: no wildcard scope can ever be issued.
    expect(spec.API_KEY_SCOPES).not.toContain("*");
    expect(spec.API_KEY_SCOPES).toEqual(["read:quotes", "read:invoices", "read:clients"]);
  });
});

describe("docs page + OpenAPI spec", () => {
  it("/docs/api renders from the shared reference module", () => {
    const page = read("src", "app", "docs", "api", "page.tsx");
    expect(page).toContain('from "@/lib/api-reference"');
    expect(page).toContain("API_ENDPOINTS");
  });

  it("/api/openapi.json is generated from the shared reference module", () => {
    const route = read("src", "app", "api", "openapi.json", "route.ts");
    expect(route).toContain('from "@/lib/api-reference"');
    expect(route).toContain('"3.1.0"');
    expect(route).toContain("ErrorEnvelope");
  });

  it("error codes documented = codes the auth module can emit", () => {
    const authSrc = read("src", "app", "api", "v1", "auth.ts");
    // Every literal code thrown/defaulted in auth.ts appears in the docs.
    const codes = [...authSrc.matchAll(/code = "([a-z_]+)"|code: "([a-z_]+)"|return "([a-z_]+)"/g)]
      .map((m) => m[1] ?? m[2] ?? m[3])
      .filter((c): c is string => Boolean(c) && c !== "string");
    const documented = new Set(spec.API_ERROR_CODES.map((e) => e.code));
    const missing = [...new Set(codes)].filter((c) => !documented.has(c));
    expect(missing, "auth.ts codes missing from API_ERROR_CODES").toEqual([]);
  });

  it("key prefix in the docs matches the generator", async () => {
    const keys = read("src", "server", "api-keys.ts");
    const m = keys.match(/const KEY_PREFIX = "([^"]+)"/);
    expect(m, "KEY_PREFIX not found in api-keys.ts").toBeTruthy();
    expect(spec.API_KEY_PREFIX).toBe(m![1]);
  });
});
