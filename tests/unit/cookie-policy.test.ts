import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Drift guard for /cookies (Cookie & Storage Policy).
 *
 * The policy promises an exhaustive inventory. This suite scans the source
 * tree for every browser-storage key and cookie name the app actually uses
 * and fails if any of them is missing from the page — so adding a new
 * localStorage key without documenting it breaks the build, not compliance.
 */

const ROOT = process.cwd();
const PAGE = fs.readFileSync(path.join(ROOT, "src", "app", "cookies", "page.tsx"), "utf8");

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx)$/.test(entry.name)) out.push(full);
  }
  return out;
}

/** Literal keys passed to localStorage/sessionStorage (get|set|remove)Item. */
function collectStorageKeys(): Map<string, string> {
  const keys = new Map<string, string>(); // key -> file
  const files = walk(path.join(ROOT, "src"));
  const getItem = /localStorage\.getItem\(\s*["']([^"']+)["']|localStorage\.setItem\(\s*["']([^"']+)["']/g;
  const setItem = /sessionStorage\.getItem\(\s*["']([^"']+)["']|sessionStorage\.setItem\(\s*["']([^"']+)["']/g;
  for (const file of files) {
    const src = fs.readFileSync(file, "utf8");
    for (const re of [getItem, setItem]) {
      re.lastIndex = 0;
      let m: RegExpExecArray | null;
      while ((m = re.exec(src))) {
        const key = m[1] ?? m[2];
        if (key) keys.set(key, path.relative(ROOT, file));
      }
    }
    // const KEY = "literal" referenced by *Storage.setItem/getItem in same file
    const decl = /const\s+\w*(?:STORAGE_KEY|DISMISS_KEY|KEY)\w*\s*=\s*["']([^"']+)["']/g;
    let d: RegExpExecArray | null;
    while ((d = decl.exec(src))) {
      const name = d[1];
      if (/Storage\.(get|set|remove)Item\(/.test(src) && name) keys.set(name, path.relative(ROOT, file));
    }
  }
  return keys;
}

describe("Cookie & Storage Policy inventory", () => {
  it("documents every localStorage/sessionStorage key used in src/", () => {
    const keys = collectStorageKeys();
    expect(keys.size, "no storage keys found — scanner broken?").toBeGreaterThan(3);
    const missing = [...keys.entries()].filter(([key]) => !PAGE.includes(key));
    expect(
      missing.map(([key, file]) => `${key} (${file})`),
      "storage key used in code but absent from src/app/cookies/page.tsx",
    ).toEqual([]);
  });

  it("documents every cookie the app sets", () => {
    // Cookie names the server issues (Better Auth prefix "qtt." + portal).
    const cookies = [
      "qtt.session_token",
      "qtt.session_data",
      "qtt.dont_remember",
      "qtt.two_factor",
      "qtt.trust_device",
      "qtt.portal-session",
    ];
    const missing = cookies.filter((name) => !PAGE.includes(name));
    expect(missing, "cookie absent from the /cookies page").toEqual([]);
  });

  it("states the non-consent position and control story (PECR)", () => {
    expect(PAGE).toMatch(/strictly necessary/i);
    expect(PAGE).toMatch(/do not require your consent|no consent/i);
    expect(PAGE).toMatch(/advertising|tracking/i);
    // Withdrawal must be explained (dark-pattern rule: easy to refuse).
    expect(PAGE).toMatch(/delet|clear/i);
  });

  it("is linked from the places users meet the cookie notice", () => {
    const banner = fs.readFileSync(path.join(ROOT, "src", "components", "layout", "CookieBanner.tsx"), "utf8");
    expect(banner).toContain('href="/cookies"');
    const legalPage = fs.readFileSync(path.join(ROOT, "src", "components", "legal", "LegalPage.tsx"), "utf8");
    expect(legalPage).toContain('href="/cookies"');
    const privacy = fs.readFileSync(path.join(ROOT, "src", "app", "privacy", "page.tsx"), "utf8");
    expect(privacy).toContain('href="/cookies"');
  });

  it("privacy policy no longer claims the wrong 30-day session duration", () => {
    const privacy = fs.readFileSync(path.join(ROOT, "src", "app", "privacy", "page.tsx"), "utf8");
    // Regression: §6 used to say "session cookies, up to 30 days".
    expect(privacy).not.toMatch(/session cookies, up to 30 days/);
    expect(privacy).toMatch(/browser-session|browser session/i);
  });
});
