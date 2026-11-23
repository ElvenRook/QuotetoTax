import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { COPYRIGHT_YEAR, COPYRIGHT_HOLDER, COPYRIGHT_NOTICE } from "@/lib/copyright";
import { APP_VERSION } from "@/lib/version";
import { appendCopyrightFooter } from "@/server/email-transport";

describe("copyright notice", () => {
  it("renders the canonical single-line notice", () => {
    expect(COPYRIGHT_NOTICE).toBe(`© ${COPYRIGHT_YEAR} ${COPYRIGHT_HOLDER}. All rights reserved.`);
  });

  it("starts with the © symbol", () => {
    expect(COPYRIGHT_NOTICE.startsWith("©")).toBe(true);
  });

  it("is a static year (no new Date() drift / hydration mismatch)", () => {
    expect(COPYRIGHT_YEAR).toBe(2026);
  });

  it("appears in the root LICENSE file", () => {
    const license = readFileSync(join(process.cwd(), "LICENSE"), "utf8");
    expect(license).toContain(`Copyright ${COPYRIGHT_YEAR} ${COPYRIGHT_HOLDER}. All rights reserved.`);
  });

  it("is wired into every surface group", () => {
    const surfaces: Array<[string, string]> = [
      ["auth screens", "src/app/(auth)/layout.tsx"],
      ["portal login", "src/app/portal/login/page.tsx"],
      ["legal pages", "src/components/legal/LegalPage.tsx"],
      ["settings", "src/components/settings/Settings.tsx"],
      ["help center", "src/components/help/Help.tsx"],
      ["getting-started guide", "src/app/help/getting-started/page.tsx"],
      ["email transport", "src/server/email-transport.ts"],
    ];
    for (const [label, file] of surfaces) {
      const src = readFileSync(join(process.cwd(), file), "utf8");
      expect(src, `${label} (${file}) must reference the copyright module`).toContain("@/lib/copyright");
    }
  });
});

describe("APP_VERSION", () => {
  it("stays in sync with package.json", () => {
    const pkg = JSON.parse(readFileSync(join(process.cwd(), "package.json"), "utf8")) as {
      version: string;
    };
    expect(APP_VERSION).toBe(pkg.version);
  });
});

describe("appendCopyrightFooter — transactional email footer", () => {
  it("appends the notice after a separator", () => {
    const out = appendCopyrightFooter("Your sign-in link: https://example.com/reset");
    expect(out).toContain("https://example.com/reset");
    expect(out.endsWith(COPYRIGHT_NOTICE)).toBe(true);
    expect(out).toContain("\n\n—\n");
  });

  it("trims trailing whitespace so the separator stays clean", () => {
    expect(appendCopyrightFooter("Hello  \n\n")).toBe(`Hello\n\n—\n${COPYRIGHT_NOTICE}`);
  });

  it("is idempotent enough not to double-space a normal body", () => {
    const once = appendCopyrightFooter("Body");
    expect(once.split(COPYRIGHT_NOTICE)).toHaveLength(2);
  });
});
