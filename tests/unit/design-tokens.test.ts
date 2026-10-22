import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/**
 * Design-token integrity guard.
 *
 * Tailwind v4 silently emits **no CSS at all** for a utility whose theme key
 * does not exist — `dark:bg-primary-950/30` referenced a `primary-950` step
 * that was never defined, so three call sites rendered nothing in dark mode
 * with no build error, no lint error and no test failure. axe cannot see it
 * either, because the element still had a background from another class.
 *
 * This suite closes that gap:
 *   1. every project colour utility used in src must exist in the theme;
 *   2. `:root` and `.dark` must declare the same token set (a token added to
 *      only one scope silently keeps the other theme's value);
 *   3. the contrast fixes in globals.css must stay in place.
 */

const ROOT = process.cwd();
const CSS = join(ROOT, "src", "app", "globals.css");

/** Project colour families only — Tailwind's built-in ramps (slate, zinc, red,
 *  sky…) ship with defaults, so `bg-slate-950` is valid without being declared
 *  here. `primary` is the only stepped project family. */
const FAMILIES =
  "primary|text-muted|text-faint|surface-muted|border-muted|surface|background|foreground|success|warning|danger";

/** Matches a project colour utility; group 1 = numeric step, if any. */
const USAGE = new RegExp(
  String.raw`\b(?:bg|text|border|ring|outline|divide|from|to|via|fill|stroke|accent|caret|shadow|decoration)-(?:${FAMILIES})(?:-(\d{1,3}))?\b`,
  "g",
);

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(entry.name) && !/\.test\.(ts|tsx)$/.test(entry.name)) out.push(p);
  }
  return out;
}

/** Tokens declared in `@theme` (e.g. `--color-primary-50: …`). */
function themeKeys(css: string): Set<string> {
  const block = css.match(/@theme[^{]*\{([\s\S]*?)\n\}/);
  const keys = new Set<string>();
  for (const m of (block?.[1] ?? "").matchAll(/--color-([a-z0-9-]+)\s*:/g)) keys.add(m[1]);
  return keys;
}

/** Tokens declared in a scope block — `:root { … }` or `.dark { … }`. */
function scopeKeys(css: string, scope: RegExp): Set<string> {
  const block = css.match(scope);
  const keys = new Set<string>();
  for (const m of (block?.[1] ?? "").matchAll(/--color-([a-z0-9-]+)-base\s*:/g)) keys.add(m[1]);
  return keys;
}

describe("design tokens", () => {
  const css = readFileSync(CSS, "utf8");

  it("declares :root and .dark with an identical token set", () => {
    const light = scopeKeys(css, /:root\s*\{([\s\S]*?)\n\}/);
    const dark = scopeKeys(css, /\.dark\s*\{([\s\S]*?)\n\}/);

    const onlyLight = [...light].filter((k) => !dark.has(k));
    const onlyDark = [...dark].filter((k) => !light.has(k));

    expect(light.size).toBeGreaterThan(5);
    expect({ onlyLight, onlyDark }).toEqual({ onlyLight: [], onlyDark: [] });
  });

  it("keeps the slate-500 / text-muted contrast override (WCAG 1.4.3)", () => {
    // Tailwind v4's slate-500 (#62748e) measures 4.35–4.38:1 on red-50 and
    // primary-50, and text-muted (#64748b) fails the same two surfaces.
    expect(css).toContain("--color-slate-500: #5b6c86");
    expect(css).toContain("--color-text-muted-base: #5b6c86");
  });

  it("every project colour utility used in src exists in the theme", () => {
    const known = themeKeys(css);
    const missing = new Map<string, string>();

    for (const file of walk(join(ROOT, "src"))) {
      const src = readFileSync(file, "utf8");
      const rel = file.slice(ROOT.length + 1);

      for (const m of src.matchAll(USAGE)) {
        const full = m[0];
        const step = m[1];
        // Drop the utility prefix (`bg-`, `text-`, `placeholder-`…) to get the
        // token name: `text-text-muted` → `text-muted`, `bg-primary-600` →
        // `primary-600`. Family alternatives are ordered longest-first, so the
        // prefix strip is unambiguous.
        const token = full.slice(full.indexOf("-") + 1);

        if (token === "primary") {
          missing.set(`${full} (in ${rel})`, "primary must carry a step (50–900)");
          continue;
        }
        if (!known.has(token)) {
          missing.set(
            `${full} (in ${rel})`,
            `theme declares no --color-${token}${step ? "" : ""}`,
          );
        }
      }
    }

    expect([...missing.entries()]).toEqual([]);
  });

  it("never references primary-950 (the step that emitted no CSS)", () => {
    const offenders = walk(join(ROOT, "src"))
      .filter((f) => readFileSync(f, "utf8").includes("primary-950"))
      .map((f) => f.slice(ROOT.length + 1));

    expect(offenders).toEqual([]);
  });
});
