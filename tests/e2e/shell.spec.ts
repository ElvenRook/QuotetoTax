import { test, expect, type Page } from "@playwright/test";
import { signIn, gotoStable, expectNoHorizontalOverflow, expectTapTargets } from "./helpers";

const MOBILE_PROJECTS = ["pixel-7", "galaxy-s8", "iphone-15"];

async function expectShell(page: Page, mobile: boolean) {
  const quickNav = page.getByRole("navigation", { name: "Quick navigation" });
  if (mobile) {
    await expect(quickNav).toBeVisible();
    await expectTapTargets(page);
  } else {
    await expect(quickNav).toBeHidden();
    await expect(page.getByRole("link", { name: /Quotations/ }).first()).toBeVisible();
  }
  await expectNoHorizontalOverflow(page);
}

for (const page of ["/dashboard", "/calendar", "/invoices", "/settings", "/help"] as const) {
  test(`${page} renders with the app shell intact`, async ({ page: p }, testInfo) => {
    await signIn(p);
    await gotoStable(p, page);
    await expect(p.getByRole("heading", { level: 1 })).toBeVisible();
    await expectShell(p, MOBILE_PROJECTS.includes(testInfo.project.name));
  });
}

test("help page links to terms and privacy", async ({ page: p }) => {
  await signIn(p);
  await gotoStable(p, "/help");
  await expect(p.getByRole("link", { name: /Terms/ }).first()).toBeVisible();
  await expect(p.getByRole("link", { name: /Privacy Policy/ }).first()).toBeVisible();
});