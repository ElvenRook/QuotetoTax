import { expect, test } from "@playwright/test";
import {
  expectNoHorizontalOverflow,
  expectTapTargets,
  gotoStable,
  signIn,
} from "./helpers";

const VIEWPORTS = [
  { name: "375", width: 375, height: 667 },
  { name: "390", width: 390, height: 844 },
  { name: "768", width: 768, height: 1024 },
];

const APP_SCREENS = [
  "/dashboard",
  "/dashboard/tax-quarters",
  "/clients",
  "/clients/new",
  "/quotations",
  "/quotations/new",
  "/invoices",
  "/invoices/new",
  "/credit-notes",
  "/recurring-invoices",
  "/calendar",
  "/expenses",
  "/mileage",
  "/jobs",
  "/bank-imports",
  "/receipts",
  "/import",
  "/certificates",
  "/purchase-orders",
  "/suppliers",
  "/self-assessment",
  "/cis",
  "/vat",
  "/time-tracking",
  "/assets",
  "/settings",
  "/settings/team",
  "/help",
  "/privacy",
  "/terms",
];

const PUBLIC_SCREENS = ["/auth/signin", "/privacy", "/terms"];

test("responsive audit at 375/390/768 across all main screens", async ({ page }) => {
  test.skip(!!process.env.CI, "local audit tool — CI runs the standard suite");
  test.setTimeout(900_000);
  const issues: string[] = [];
  const record = async (label: string, fn: () => Promise<void>) => {
    try {
      await fn();
    } catch (e) {
      issues.push(`${label} :: ${(e as Error).message.replace(/\s*\n\s*/g, " | ")}`);
    }
  };

  const checkViewportMeta = async () => {
    const content = await page
      .locator('meta[name="viewport"]')
      .getAttribute("content")
      .catch(() => null);
    expect(content, "viewport meta missing viewport-fit=cover").toContain("viewport-fit=cover");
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

  const auditCurrentScreen = async (label: string, checkShellSafeAreas = true) => {
    await record(`${label} overflow`, () => expectNoHorizontalOverflow(page));
    await record(`${label} tap-targets`, () => expectTapTargets(page));
    if (checkShellSafeAreas) {
      await record(`${label} safe-areas`, checkSafeAreas);
    }
    const slug = label.replace(/[^a-z0-9]+/gi, "-").toLowerCase();
    await page
      .screenshot({ path: `test-results/responsive-audit/${slug}.png` })
      .catch(() => {});
  };

  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.context().clearCookies();

    await record(`${vp.name} /auth/signin nav`, () => gotoStable(page, "/auth/signin"));
    await record(`${vp.name} /auth/signin viewport-meta`, checkViewportMeta);
    await auditCurrentScreen(`${vp.name} /auth/signin`, false);

    await signIn(page);

    for (const route of APP_SCREENS) {
      const label = `${vp.name} ${route}`;
      await record(`${label} nav`, () => gotoStable(page, route));
      await auditCurrentScreen(label, !PUBLIC_SCREENS.includes(route));
    }
  }

  if (issues.length > 0) {
    console.log(`\nRESPONSIVE AUDIT: ${issues.length} issue(s)\n${issues.join("\n")}\n`);
  } else {
    console.log("\nRESPONSIVE AUDIT: no issues found\n");
  }
  expect(issues, `responsive audit issues:\n${issues.join("\n")}`).toEqual([]);
});
