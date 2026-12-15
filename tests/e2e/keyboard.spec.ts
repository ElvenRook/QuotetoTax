import { test, expect } from "@playwright/test";
import {
  gotoStable,
  signIn,
  stamp,
  fillStable,
  currentTotp,
  readOwnerTotpSecret,
  OWNER_EMAIL,
  OWNER_PASSWORD,
} from "./helpers";

/**
 * Phase 5 automated keyboard journey (docs/accessibility-plan.md).
 * Covers: keyboard-only sign-in, skip-link → main, account-menu arrow keys +
 * Escape focus restore, and ConfirmDialog focus trap. The deeper human AT
 * pass (NVDA/VoiceOver) stays a manual checklist item.
 */

test.describe("Keyboard operability (Phase 5)", () => {
  test("sign-in form is fully operable with the keyboard", async ({ page }) => {
    test.setTimeout(90_000);
    await page
      .context()
      .setExtraHTTPHeaders({ "x-forwarded-for": `10.12.0.${Math.floor(Math.random() * 250) + 1}` });
    await page.addInitScript(() => {
      localStorage.setItem("qtt.cookie-banner-dismissed", "1");
    });
    await gotoStable(page, "/auth/signin");

    // Tab to email (the Google button precedes the form in DOM order).
    for (let i = 0; i < 12; i++) {
      if (await page.evaluate(() => document.activeElement?.id === "email")) break;
      await page.keyboard.press("Tab");
    }
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("email");
    await page.keyboard.type(OWNER_EMAIL);

    for (let i = 0; i < 5; i++) {
      if (await page.evaluate(() => document.activeElement?.id === "password")) break;
      await page.keyboard.press("Tab");
    }
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("password");
    await page.keyboard.type(OWNER_PASSWORD);

    // Tab past the show-password toggle to the submit button, then Enter.
    for (let i = 0; i < 5; i++) {
      const onSubmit = await page.evaluate(
        () =>
          (document.activeElement as HTMLButtonElement | null)?.type === "submit" &&
          (document.activeElement?.textContent ?? "").includes("Sign in"),
      );
      if (onSubmit) break;
      await page.keyboard.press("Tab");
    }
    const onSubmit = await page.evaluate(
      () =>
        (document.activeElement as HTMLButtonElement | null)?.type === "submit" &&
        (document.activeElement?.textContent ?? "").includes("Sign in"),
    );
    expect(onSubmit, "submit button never received keyboard focus").toBe(true);
    await page.keyboard.press("Enter");

    // MFA is mandatory: the password step ends on the second-factor challenge,
    // which must itself be keyboard-operable (focus lands on the code field).
    await page.waitForURL(/\/auth\/two-factor/, { timeout: 60_000 });
    for (let i = 0; i < 10; i++) {
      if (await page.evaluate(() => document.activeElement?.id === "mfa-code")) break;
      await page.keyboard.press("Tab");
    }
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("mfa-code");

    const secret = readOwnerTotpSecret();
    let landed = false;
    for (let attempt = 0; attempt < 2 && !landed; attempt++) {
      // Never submit a code that expires mid-request (window boundary).
      const left = 30_000 - (Date.now() % 30_000);
      if (left < 3_000) await page.waitForTimeout(left + 250);
      if (attempt > 0) {
        await page.keyboard.press("ControlOrMeta+a");
        await page.keyboard.press("Backspace");
      }
      await page.keyboard.type(currentTotp(secret));
      await page.keyboard.press("Enter");
      landed = await page
        .waitForURL(/\/dashboard/, { timeout: 30_000 })
        .then(() => true)
        .catch(() => false);
    }
    expect(landed, "TOTP step did not complete with the keyboard").toBe(true);
  });

  test("skip link is the first tab stop and moves focus to main", async ({ page }) => {
    test.setTimeout(90_000);
    await signIn(page);
    await gotoStable(page, "/dashboard");

    await page.keyboard.press("Tab");
    const firstStop = await page.evaluate(() => ({
      href: (document.activeElement as HTMLAnchorElement | null)?.getAttribute("href"),
    }));
    expect(firstStop.href, "first Tab stop should be the skip link").toBe("#main");

    await page.keyboard.press("Enter");
    expect(await page.evaluate(() => document.activeElement?.id)).toBe("main");
  });

  test("account menu: arrows navigate, Escape closes and restores focus", async ({ page }) => {
    test.setTimeout(90_000);
    await signIn(page);
    await gotoStable(page, "/dashboard");

    // Desktop sidebar + mobile header both render a trigger — pick whichever
    // is visible at the current viewport (the sidebar is hidden <1024px).
    const trigger = page.locator('button[aria-label^="Account menu"]:visible').first();
    await trigger.focus();
    await page.keyboard.press("Enter");
    await expect(trigger).toHaveAttribute("aria-expanded", "true");
    await expect(page.locator('[role="menu"]')).toBeVisible();

    await page.keyboard.press("ArrowDown");
    expect(
      await page.evaluate(() => !!document.activeElement?.closest('[role="menu"]')),
      "ArrowDown should move focus into the menu",
    ).toBe(true);

    await page.keyboard.press("Escape");
    await expect(trigger).toHaveAttribute("aria-expanded", "false");
    expect(
      await page.evaluate(() => document.activeElement?.getAttribute("aria-label")),
      "Escape should restore focus to the menu trigger",
    ).toMatch(/^Account menu/);
  });

  test("confirm dialog traps focus and Escape closes it", async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);

    // Throwaway client so the delete flow has a target.
    const s = stamp();
    const createRes = await page.request.post("/api/clients", {
      data: { name: `KB Dialog ${s}` },
    });
    expect(createRes.ok(), await createRes.text()).toBe(true);
    const clientId = (await createRes.json()).data.client.id;

    await gotoStable(page, "/clients");
    // The list is paginated + debounced-search — filter to the throwaway row.
    await fillStable(page.getByLabel("Search clients"), `KB Dialog ${s}`);
    const row = page
      .locator("li")
      .filter({ has: page.getByRole("heading", { name: `KB Dialog ${s}`, level: 2 }) });
    await expect(row).toBeVisible();
    const trigger = row.getByRole("button", { name: "Delete" });
    await trigger.focus();
    await page.keyboard.press("Enter");

    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toBeVisible();
    expect(
      await page.evaluate(() => !!document.activeElement?.closest('[role="alertdialog"]')),
      "focus should start inside the dialog",
    ).toBe(true);

    // Tab several times — focus must never leave the modal.
    for (let i = 0; i < 8; i++) {
      await page.keyboard.press("Tab");
      expect(
        await page.evaluate(() => !!document.activeElement?.closest('[role="alertdialog"]')),
        `Tab press ${i + 1} escaped the dialog focus trap`,
      ).toBe(true);
    }

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();

    // Clean up the throwaway client via the API (not the UI). WebKit can reset
    // the keep-alive connection right after the dialog closes, so retry before
    // treating cleanup as a failure.
    let delRes: Awaited<ReturnType<typeof page.request.delete>> | null = null;
    for (let attempt = 0; attempt < 3 && !delRes; attempt++) {
      try {
        delRes = await page.request.delete(`/api/clients/${clientId}`);
      } catch (e) {
        if (attempt === 2) {
          test.info().annotations.push({ type: "warning", description: `client cleanup failed: ${String(e)}` });
        } else {
          await page.waitForTimeout(500);
        }
      }
    }
    if (delRes) expect(delRes.ok(), await delRes.text()).toBe(true);
  });
});
