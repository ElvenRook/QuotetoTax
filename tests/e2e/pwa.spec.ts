import { test, expect } from "@playwright/test";
import { gotoStable, signIn } from "./helpers";

/**
 * Offline PWA (roadmap D.3 v1 — read-only cache).
 * Chromium-only: Playwright WebKit/Firefox service-worker support in the
 * emulated offline context is unreliable; cross-browser PWA behaviour is
 * covered by the unit suite + real-device manual install checks.
 */

test.describe("Offline PWA", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "SW offline emulation is chromium-only");

  test("previously visited pages keep working offline; new pages show the fallback", async ({
    page,
    context,
  }) => {
    test.setTimeout(240_000);

    await signIn(page);

    // Wait for the SW to install and take control, then reload so the next
    // page load is intercepted (registration is prod/e2e-flag only).
    await page.evaluate(() => navigator.serviceWorker.ready);
    if (!(await page.evaluate(() => !!navigator.serviceWorker.controller))) {
      await page.reload();
      await page.waitForLoadState("load");
      await page.evaluate(() => navigator.serviceWorker.ready);
    }
    expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true);

    // The SW only caches into a per-user runtime cache once the page posts a
    // SESSION message (materialised via caches.open). Wait for it to exist so
    // the first post-sign-in navigation doesn't race the async SESSION post
    // and get left uncached.
    await expect
      .poll(
        () =>
          page.evaluate(async () => (await caches.keys()).some((k) => k.startsWith("qtt-runtime-"))),
        { timeout: 15_000 },
      )
      .toBe(true);

    // Visit both pages ONLINE under SW control so they (and their assets)
    // land in the per-user runtime cache.
    await gotoStable(page, "/clients");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    await gotoStable(page, "/dashboard");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    await context.setOffline(true);

    // Hard navigation to a cached page: served from the runtime cache. Use a
    // direct goto (not gotoStable) — its hydration wait can't fully complete
    // offline and burns the test budget; a bounded navigation timeout surfaces
    // a real failure instead of hanging.
    await page.goto("/clients", { waitUntil: "domcontentloaded", timeout: 20_000 });
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 15_000 });

    // Unvisited page: the offline fallback, never another tenant's data.
    await page.goto("/mileage", { waitUntil: "domcontentloaded", timeout: 20_000 });
    await expect(page.getByRole("heading", { name: "You're offline" })).toBeVisible({
      timeout: 15_000,
    });

    await context.setOffline(false);
  });
});
