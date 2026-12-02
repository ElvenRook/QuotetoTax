import { test, expect, type Page } from "@playwright/test";
import {
  completeTotpChallenge,
  fillStable,
  gotoStable,
  OWNER_EMAIL,
  OWNER_PASSWORD,
  signIn,
} from "./helpers";

/** Every test gets its own client address so sign-in/rate-limit buckets never
 *  bleed between parallel workers. */
function isolateAddress(page: Page) {
  return page
    .context()
    .setExtraHTTPHeaders({ "x-forwarded-for": `10.10.0.${Math.floor(Math.random() * 250) + 1}` });
}

/** Password sign-in only — stops on the second-factor challenge. */
async function submitPassword(page: Page) {
  await isolateAddress(page);
  await gotoStable(page, "/auth/signin");
  await fillStable(page.locator("#email"), OWNER_EMAIL);
  await fillStable(page.locator("#password"), OWNER_PASSWORD);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  await expect(page).toHaveURL(/\/auth\/two-factor/, { timeout: 30_000 });
  await expect(page.locator("#mfa-code")).toBeVisible();
}

test.describe("mandatory two-factor authentication", () => {
  test("password sign-in stops at the TOTP challenge and the app is blocked until it passes", async ({
    page,
  }) => {
    await submitPassword(page);

    // No session exists yet (the challenge rides a short-lived 2FA cookie), so
    // data APIs are refused outright — never a half-authenticated data plane.
    const blocked = await page.request.get("/api/quotations");
    expect([401, 403]).toContain(blocked.status());

    await completeTotpChallenge(page);
    await expect(page).toHaveURL(/\/dashboard/);

    const allowed = await page.request.get("/api/quotations");
    expect(allowed.ok()).toBe(true);
  });

  test("a wrong code is rejected and does not sign you in", async ({ page }) => {
    await submitPassword(page);
    await fillStable(page.locator("#mfa-code"), "000000");
    await page.getByRole("button", { name: "Verify", exact: true }).click();
    await expect(page.locator('p[role="alert"]')).toContainText(
      /wasn't accepted|not accepted|invalid|too many attempts/i,
      { timeout: 20_000 },
    );
    await expect(page).toHaveURL(/\/auth\/two-factor/);
  });

  test("the challenge offers a backup-code path and a passkey path", async ({ page }) => {
    await submitPassword(page);
    await page.getByRole("button", { name: "Use a backup code" }).click();
    await expect(page.locator("#mfa-backup-code")).toBeVisible();
    await page.getByRole("button", { name: "Use your authenticator app" }).click();
    await expect(page.locator("#mfa-code")).toBeVisible();
    // Hardware/roaming authenticators are supported, so the passkey button is
    // offered wherever WebAuthn exists (Chromium/Firefox/WebKit all do).
    await expect(page.getByRole("button", { name: "Use a passkey" })).toBeVisible();
  });

  test("the optional 2FA disable endpoint is gone", async ({ page }) => {
    await signIn(page);
    const res = await page.request.post("/api/auth/two-factor/disable", {
      headers: { Origin: "http://localhost:3100" },
      data: {},
    });
    expect(res.status()).toBe(404);
  });

  test("security settings show mandatory MFA and passkeys with no off switch", async ({ page }) => {
    await signIn(page);
    await gotoStable(page, "/settings/security");
    await expect(page.getByRole("heading", { name: "Two-factor authentication" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Passkeys" })).toBeVisible();
    await expect(page.getByRole("button", { name: /turn off|disable two-factor|disable 2fa/i })).toHaveCount(0);
    await expect(page.getByRole("button", { name: /add a passkey/i })).toBeVisible();
    await expect(page.getByRole("button", { name: /generate new backup codes/i })).toBeVisible();
  });

  test("redirects away from the MFA screens once verified", async ({ page }) => {
    await signIn(page);
    await gotoStable(page, "/auth/two-factor");
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
  });
});
