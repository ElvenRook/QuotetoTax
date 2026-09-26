import { test, expect, type Page, type Locator } from "@playwright/test";
import {
  signIn,
  gotoStable,
  fillStable,
  acquireOwnerCredentials,
  OWNER_EMAIL,
  OWNER_PASSWORD,
} from "./helpers";

/** Temporary password used mid-test — always restored to OWNER_PASSWORD at the end. */
const TEMP_PASSWORD = "N3w!PassPhrase99";

async function openAccountMenu(page: Page) {
  // Both desktop and mobile UserMenu instances exist in the DOM; role
  // selectors only match the visible one (hidden via display:none).
  await page.getByRole("button", { name: "Account menu" }).click();
  await expect(page.getByRole("menu", { name: "Account" })).toBeVisible();
}

async function openChangePassword(page: Page): Promise<Locator> {
  await page.getByRole("menuitem", { name: /Change password/ }).click();
  const dialog = page.getByRole("dialog", { name: /Change your password/ });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function submitChange(page: Page, current: string, next: string, confirm: string) {
  const dialog = page.getByRole("dialog", { name: /Change your password/ });
  await fillStable(dialog.locator("#change-password-current"), current);
  await fillStable(dialog.locator("#change-password-new"), next);
  await fillStable(dialog.locator("#change-password-confirm"), confirm);
  // The owner account is shared by every parallel worker: a successful change
  // with "Sign out all other devices" checked (the dialog default) deletes the
  // other workers' session cookies, so their next change-password call comes
  // back 401 UNAUTHORIZED instead of the expected 400 INVALID_PASSWORD
  // (reproduced as the generic "Couldn't change your password" alert when
  // user-profile runs overlap). The default-checked state is asserted in
  // step 2 above; revocation itself has no assertion to protect.
  await dialog.getByRole("checkbox", { name: /Sign out all other devices/ }).uncheck();
  await dialog.getByRole("button", { name: "Update password" }).click();
  return dialog;
}

async function signOutViaMenu(page: Page) {
  await openAccountMenu(page);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/auth\/signin/);
}

async function signInWith(page: Page, password: string) {
  await page
    .context()
    .setExtraHTTPHeaders({ "x-forwarded-for": `10.10.0.${Math.floor(Math.random() * 250) + 1}` });
  await gotoStable(page, "/auth/signin");
  await fillStable(page.locator("#email"), OWNER_EMAIL);
  await fillStable(page.locator("#password"), password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/dashboard/);
}

test.describe("user profile menu and change password", () => {
  test("shows account info, rejects bad input, changes password, and restores the seed password", async ({
    page,
  }) => {
    test.setTimeout(240_000);
    await signIn(page);

    // --- 1. Account menu shows org-sourced account info ---
    await openAccountMenu(page);
    const menu = page.getByRole("menu", { name: "Account" });
    await expect(menu.getByText("Demo Owner")).toBeVisible();
    await expect(menu.getByText(OWNER_EMAIL)).toBeVisible();
    await expect(menu.getByText("Account ID")).toBeVisible();
    await expect(menu.locator("dd.font-mono")).toBeVisible();
    await expect(menu.getByText("Role")).toBeVisible();
    await expect(menu.getByText("Owner", { exact: true })).toBeVisible();
    await expect(menu.getByText("Business")).toBeVisible();

    // --- 2. Dialog renders with all three fields + revoke checkbox ---
    let dialog = await openChangePassword(page);
    await expect(dialog.locator("#change-password-current")).toBeVisible();
    await expect(dialog.locator("#change-password-new")).toBeVisible();
    await expect(dialog.locator("#change-password-confirm")).toBeVisible();
    await expect(dialog.getByRole("checkbox", { name: /Sign out all other devices/ })).toBeChecked();
    await expect(dialog.getByRole("button", { name: "Cancel" })).toBeVisible();

    // --- 3. Wrong current password is rejected server-side ---
    dialog = await submitChange(page, "WrongP@ssword999", TEMP_PASSWORD, TEMP_PASSWORD);
    await expect(dialog.getByRole("alert")).toContainText(/current password isn't right/i);
    await expect(page.getByText("Password changed.")).toHaveCount(0);

    // --- 4. Validation: mismatched confirm never reaches the server ---
    await fillStable(dialog.locator("#change-password-confirm"), "TotallyDifferent1!");
    await dialog.getByRole("button", { name: "Update password" }).click();
    await expect(dialog.getByRole("alert")).toContainText(/do not match/i);

    // --- 5→7. Change the shared owner password, then restore it. Until the
    // restore lands, every concurrent signIn() in other workers is rejected
    // as wrong-password (the RC3 CI flake) — hold the cross-worker
    // credentials lock for the whole window so sign-ins wait instead.
    const releaseCredentials = await acquireOwnerCredentials();
    try {
      // --- 5. Real change: seed password -> temp password ---
      dialog = await submitChange(page, OWNER_PASSWORD, TEMP_PASSWORD, TEMP_PASSWORD);
      await expect(page.getByText("Password changed.")).toBeVisible();
      await expect(dialog).toBeHidden();

      // --- 6. Sign out, then sign in with the NEW password ---
      await signOutViaMenu(page);
      await signInWith(page, TEMP_PASSWORD);

      // --- 7. Restore the documented seed password ---
      await openAccountMenu(page);
      dialog = await openChangePassword(page);
      dialog = await submitChange(page, TEMP_PASSWORD, OWNER_PASSWORD, OWNER_PASSWORD);
      await expect(page.getByText("Password changed.")).toBeVisible();
      await expect(dialog).toBeHidden();
    } finally {
      releaseCredentials();
    }

    // --- 8. Seed password works again (state fully restored) ---
    await signOutViaMenu(page);
    await signIn(page);
  });
});
