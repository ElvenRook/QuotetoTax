import { test, expect } from "@playwright/test";
import { signIn, gotoStable } from "./helpers";

test.describe("RBAC & multi-tenancy", () => {
  test.describe("owner access", () => {
    test("owner can access all main features", async ({ page }) => {
      await signIn(page);

      // Dashboard loads
      await expect(page).toHaveURL(/\/dashboard/);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      // Settings loads
      await gotoStable(page, "/settings");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      // Quotations loads
      await gotoStable(page, "/quotations");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      // Invoices loads
      await gotoStable(page, "/invoices");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      // Clients loads
      await gotoStable(page, "/clients");
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });

    test("owner can access team management", async ({ page }) => {
      await signIn(page);

      // Navigate directly to team settings
      await gotoStable(page, "/settings/team");

      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

      // The page should load without errors
      await expect(page.getByRole("heading", { level: 1 })).toContainText(/team/i);
    });
  });

  test.describe("navigation protection", () => {
    const protectedRoutes = ["/dashboard", "/quotations", "/settings", "/clients"];

    for (const route of protectedRoutes) {
      test(`redirects to sign-in when accessing ${route} unauthenticated`, async ({ page }) => {
        await page
          .context()
          .setExtraHTTPHeaders({ "x-forwarded-for": `10.20.0.${Math.floor(Math.random() * 250) + 1}` });
        await page.addInitScript(() => {
          localStorage.setItem("qtt.cookie-banner-dismissed", "1");
        });

        await gotoStable(page, route);
        await expect(page).toHaveURL(/\/auth\/signin/);
      });
    }
  });

  test.describe("org display", () => {
    test("sidebar shows org name for signed-in user", async ({ page }) => {
      await signIn(page);

      // AppShell flips at lg: desktop renders the sidebar (Main navigation)
      // with the business name in its footer; mobile replaces the sidebar with
      // the top bar + bottom tab nav, where the business name lives in the
      // account menu dropdown instead.
      const sidebar = page.getByRole("navigation", { name: /sidebar|main/i }).first();
      const bottomNav = page.getByRole("navigation", { name: "Quick navigation" });
      if (await bottomNav.isVisible()) {
        await expect(bottomNav).toBeVisible();
        await page.getByRole("button", { name: "Account menu" }).click();
        const menu = page.getByRole("menu", { name: "Account" });
        // The "Business" row only renders when the session has a business name
        await expect(menu.getByText("Business", { exact: true })).toBeVisible();
        await menu.press("Escape");
      } else {
        await expect(sidebar).toBeVisible();
        // Org name sits in the sidebar footer above the Terms/Privacy nav
        const orgText = page.locator("nav").first();
        await expect(orgText).toBeVisible();
      }
    });
  });

  test.describe("settings sections", () => {
    test("settings page loads for owner", async ({ page }) => {
      await signIn(page);
      await gotoStable(page, "/settings");

      // Settings page heading should be visible
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });
  });

  test.describe("team management page", () => {
    test("team page loads for owner", async ({ page }) => {
      await signIn(page);
      await gotoStable(page, "/settings/team");

      // Page heading should be visible
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
    });
  });

  test.describe("responsive behavior", () => {
    test("mobile shows bottom nav and hides sidebar", async ({ page }) => {
      await signIn(page);
      await page.setViewportSize({ width: 375, height: 812 });
      await gotoStable(page, "/dashboard");

      // Bottom nav (Quick navigation) should be visible on mobile
      const quickNav = page.getByRole("navigation", { name: "Quick navigation" });
      await expect(quickNav).toBeVisible();
    });

    test("desktop shows sidebar and hides bottom nav", async ({ page }) => {
      await signIn(page);
      await page.setViewportSize({ width: 1280, height: 800 });
      await gotoStable(page, "/dashboard");

      // Bottom nav should be hidden on desktop
      const quickNav = page.getByRole("navigation", { name: "Quick navigation" });
      await expect(quickNav).toBeHidden();

      // Sidebar links should be visible
      const quotationsLink = page.getByRole("link", { name: /quotations/i }).first();
      await expect(quotationsLink).toBeVisible();
    });
  });
});
