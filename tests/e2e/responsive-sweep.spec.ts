import { expect, test } from "@playwright/test";
import { expectNoHorizontalOverflow, expectTapTargets, gotoStable, signIn } from "./helpers";
import { APP_SCREENS, PUBLIC_SCREENS } from "./screens";

// responsiveness-check sweep — widths responsive-audit.spec.ts does NOT cover
// (small phones 320/414, desktop 1024/1440). Local-only, CI-skipped.
// Mobile widths get the full battery (overflow + 44px tap targets + shell
// safe areas); desktop widths check overflow + shell mode only (pointer
// targets are a touch concern; the repo allows dense controls on desktop).

type Mode = "mobile" | "desktop";

const VIEWPORTS: { name: string; width: number; height: number; mode: Mode }[] = [
  { name: "320", width: 320, height: 568, mode: "mobile" },
  { name: "414", width: 414, height: 896, mode: "mobile" },
  { name: "1024", width: 1024, height: 768, mode: "desktop" },
  { name: "1440", width: 1440, height: 900, mode: "desktop" },
];

const shellState = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const h = (el: Element | null) => (el ? el.getBoundingClientRect().height : 0);
    return {
      bottomNavHeight: h(document.querySelector('nav[aria-label="Quick navigation"]')),
      sidebarHeight: h(document.querySelector("aside")),
    };
  });

test("responsive sweep at 320/414/1024/1440 across all main screens", async ({ page }, testInfo) => {
  test.skip(!!process.env.CI, "local audit tool - CI runs the standard suite");
  test.skip(testInfo.project.name !== "chromium", "local audit tool - run with --project=chromium");
  test.setTimeout(900_000);
  const issues: string[] = [];
  const record = async (label: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      issues.push(`${label} :: ${(e as Error).message.replace(/\s*\n\s*/g, " | ")}`);
    }
  };

  const checkSafeAreas = async () => {
    const state = await page.evaluate(() => {
      const html = document.documentElement.innerHTML;
      const bottomEl = Array.from(document.querySelectorAll("*")).find((el) =>
        typeof el.className === "string" && el.className.includes("env(safe-area-inset-bottom)"),
      );
      const topEl = Array.from(document.querySelectorAll("*")).find(
        (el) => typeof el.className === "string" && el.className.includes("env(safe-area-inset-top)"),
      );
      return {
        hasBottom: html.includes("env(safe-area-inset-bottom)"),
        hasTop: html.includes("env(safe-area-inset-top)"),
        bottomVisible: bottomEl ? bottomEl.getBoundingClientRect().height > 0 : false,
        topVisible: topEl ? topEl.getBoundingClientRect().height > 0 : false,
      };
    });
    expect(state.hasBottom, "no element carries env(safe-area-inset-bottom)").toBe(true);
    expect(state.hasTop, "no element carries env(safe-area-inset-top)").toBe(true);
    expect(state.bottomVisible, "safe-area bottom element has no layout box").toBe(true);
    expect(state.topVisible, "safe-area top element has no layout box").toBe(true);
  };

  const checkShellMode = async (mode: Mode) => {
    const s = await shellState(page);
    if (mode === "mobile") {
      expect(s.bottomNavHeight, "mobile shell: bottom tab bar not visible").toBeGreaterThan(0);
      expect(s.sidebarHeight, "mobile shell: desktop sidebar visible").toBe(0);
    } else {
      expect(s.sidebarHeight, "desktop shell: sidebar not visible").toBeGreaterThan(0);
      expect(s.bottomNavHeight, "desktop shell: bottom tab bar visible").toBe(0);
    }
  };

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.context().clearCookies();

    await record(`${vp.name} /auth/signin nav`, () => gotoStable(page, "/auth/signin"));
    await signIn(page);

    for (const route of APP_SCREENS) {
      const label = `${vp.name} ${route}`;
      await record(`${label} nav`, () => gotoStable(page, route));
      await record(`${label} overflow`, () => expectNoHorizontalOverflow(page));
      if (vp.mode === "mobile") {
        await record(`${label} tap-targets`, () => expectTapTargets(page));
        if (!PUBLIC_SCREENS.includes(route)) {
          await record(`${label} safe-areas`, checkSafeAreas);
        }
      }
      if (route === "/dashboard") {
        await record(`${label} shell-mode`, () => checkShellMode(vp.mode));
      }
      const slug = `sweep-${label}`.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
      await page
        .screenshot({ path: `test-results/responsive-sweep/${slug}.png` })
        .catch(() => {});
    }
  }

  if (issues.length > 0) {
    console.log(`\nRESPONSIVE SWEEP: ${issues.length} issue(s)\n${issues.join("\n")}\n`);
  } else {
    console.log("\nRESPONSIVE SWEEP: no issues found\n");
  }
  expect(issues, `responsive sweep issues:\n${issues.join("\n")}`).toEqual([]);
});

test("app shell flips cleanly at the lg (1024px) breakpoint", async ({ page }, testInfo) => {
  test.skip(!!process.env.CI, "local audit tool - CI runs the standard suite");
  test.skip(testInfo.project.name !== "chromium", "local audit tool - run with --project=chromium");
  await signIn(page);
  for (const [width, mode] of [
    [1023, "mobile"],
    [1024, "desktop"],
  ] as const) {
    await page.setViewportSize({ width, height: 800 });
    await gotoStable(page, "/dashboard");
    const s = await shellState(page);
    if (mode === "mobile") {
      expect(s.bottomNavHeight, `${width}px: bottom tab bar not visible`).toBeGreaterThan(0);
      expect(s.sidebarHeight, `${width}px: desktop sidebar visible`).toBe(0);
    } else {
      expect(s.sidebarHeight, `${width}px: sidebar not visible`).toBeGreaterThan(0);
      expect(s.bottomNavHeight, `${width}px: bottom tab bar visible`).toBe(0);
    }
  }
});
