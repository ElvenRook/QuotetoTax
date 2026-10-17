import { chromium, type FullConfig } from "@playwright/test";

/** Warm up the dev server before tests. Turbopack compiles each route on first
 *  request, and the SSR HTML streams before the page's chunk is ready, which
 *  delays React hydration by seconds on cold starts. Route compilation is
 *  shared across browser engines, so one visit per route removes the
 *  cold-start race for every project.
 *
 *  Protected routes redirect to /auth/signin when signed out, so we sign in
 *  with the seeded owner first — otherwise only the auth pages would compile. */
export default async function globalSetup(config: FullConfig) {
  const url = config.webServer?.url ?? "http://localhost:3100";
  const browser = await chromium.launch();
  const page = await browser.newPage();
  // Own address, isolated from the per-test random XFF buckets.
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": "10.10.0.200" });

  const signedIn = await (async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await page.goto(url + "/auth/signin", { waitUntil: "domcontentloaded", timeout: 60_000 });
        await page.waitForTimeout(500);
        const email = page.locator("#email");
        const pwd = page.locator("#password");
        for (let i = 0; i < 5; i++) {
          await email.fill("owner@example.com");
          await pwd.fill("Passw0rd!2026");
          await page.waitForTimeout(400);
          if (
            (await email.inputValue()) === "owner@example.com" &&
            (await pwd.inputValue()) === "Passw0rd!2026"
          ) {
            break;
          }
        }
        await page.getByRole("button", { name: "Sign in" }).click();
        await page.waitForURL("**/dashboard", { timeout: 30_000 });
        return true;
      } catch {
        // Cold-start hydration race or transient rate limit — retry.
      }
    }
    return false;
  })();
  if (!signedIn) {
    console.warn("globalSetup: warm-up sign-in failed — protected routes may compile cold in tests");
  }

  const routes = [
    "/dashboard",
    "/clients",
    "/clients/new",
    "/quotations",
    "/quotations/new",
    "/invoices",
    "/invoices/new",
    "/credit-notes",
    "/recurring-invoices",
    "/calendar",
    "/workers",
    "/settings",
    "/help",
  ];
  for (const route of routes) {
    try {
      await page.goto(url + route, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForTimeout(300);
    } catch {
      // Route compilation failure shouldn't mask the actual test failures.
    }
  }
  await browser.close();
}