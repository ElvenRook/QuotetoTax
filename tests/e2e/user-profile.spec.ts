import { test, expect, type Page, type Locator, type Response } from "@playwright/test";
import {
  signIn,
  gotoStable,
  fillStable,
  completeTotpChallenge,
  acquireOwnerCredentials,
  OWNER_EMAIL,
  OWNER_PASSWORD,
} from "./helpers";

/** Temporary password used mid-test — always restored to OWNER_PASSWORD at the end. */
const TEMP_PASSWORD = "N3w!PassPhrase99";

/** Shared owner password as this worker last knew it: "unknown" until a
 *  successful seed sign-in proves "seed", "temp" once a change response
 *  confirmed the switch, back to "seed" when the restore response lands.
 *  Module scope so a retry inherits the state left by the previous attempt's
 *  finally. */
let passwordState: "seed" | "temp" | "unknown" = "unknown";
/** Most recent change-password response promise — awaited in finally so a
 *  request that outlives its assertion can't race the restore. */
let lastChangeRequest: Promise<Response> | null = null;

async function openAccountMenu(page: Page) {
  // Both desktop and mobile UserMenu instances exist in the DOM; role
  // selectors only match the visible one (hidden via display:none).
  await page.getByRole("button", { name: /Account menu/ }).click();
  await expect(page.getByRole("menu", { name: "Account" })).toBeVisible();
}

async function openChangePassword(page: Page): Promise<Locator> {
  await page.getByRole("menuitem", { name: /Change password/ }).click();
  const dialog = page.getByRole("dialog", { name: /Change your password/ });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function submitChange(
  page: Page,
  current: string,
  next: string,
  confirm: string,
  responseTimeoutMs = 90_000,
): Promise<Response> {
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
  // Gate on the HTTP response, not just the success toast. Auth requests took
  // 6-8s on CI runners in run 36264608501 and the real change exceeded the
  // 15s toast window while still in flight — the assertion failed, the test
  // aborted, and the change then landed, leaving the shared password as TEMP
  // so every later sign-in was rejected (pixel-7 wall, 90m job timeout).
  // 90s default after run 36322349784: the response never arrived inside 45s
  // on galaxy-s8/iphone-15 while the server was stalled.
  const responsePromise = page.waitForResponse(
    (r) => r.url().includes("/api/auth/change-password"),
    { timeout: responseTimeoutMs },
  );
  lastChangeRequest = responsePromise;
  await dialog.getByRole("button", { name: "Update password" }).click();
  return await responsePromise;
}

async function signOutViaMenu(page: Page) {
  await openAccountMenu(page);
  // Slow runners stretched sign-out past the 15s URL wait in attempt 1 of run
  // 36264608501 — wait for the request too, and give the URL transition 30s.
  const signOutDone = page
    .waitForResponse((r) => r.url().includes("/api/auth/sign-out"), { timeout: 30_000 })
    .catch(() => null);
  await page.getByRole("menuitem", { name: "Sign out" }).click();
  await signOutDone;
  await expect(page).toHaveURL(/\/auth\/signin/, { timeout: 30_000 });
}

async function signInWith(page: Page, password: string) {
  await page
    .context()
    .setExtraHTTPHeaders({ "x-forwarded-for": `10.10.0.${Math.floor(Math.random() * 250) + 1}` });
  await gotoStable(page, "/auth/signin");
  await fillStable(page.locator("#email"), OWNER_EMAIL);
  await fillStable(page.locator("#password"), password);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  // MFA is mandatory — a successful password step lands on the challenge.
  const leftSignin = await page
    .waitForURL(/\/auth\/two-factor|\/dashboard/, { timeout: 30_000 })
    .then(() => true)
    .catch(() => false);
  if (!leftSignin) throw new Error(`sign-in did not leave /auth/signin (at ${page.url()})`);
  if (/\/auth\/two-factor/.test(page.url())) await completeTotpChallenge(page);
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 30_000 });
}

/** Best-effort restore of the shared owner password, driven from finally.
 *  Covers every state an abort can leave behind: signed out (re-sign-in,
 *  trying TEMP then falling back to SEED), a stale dialog open (close it), or
 *  the password already back at seed (a rejected current-password counts as
 *  success). Two attempts, then a loud throw — a silent leak would reject
 *  every later sign-in in the run (the pixel-7 cascade in 36264608501); the
 *  next CI run heals anyway via e2e-setup's force-refresh. */
async function restoreSeedAfterAbort(page: Page) {
  for (let attempt = 1; attempt <= 2; attempt++) {
    try {
      if (page.url().includes("/auth/signin")) {
        try {
          await signInWith(page, TEMP_PASSWORD);
        } catch {
          await signInWith(page, OWNER_PASSWORD);
          passwordState = "seed";
          return; // never left seed — nothing to restore
        }
      }
      const staleDialog = page.getByRole("dialog", { name: /Change your password/ });
      if (await staleDialog.isVisible().catch(() => false)) {
        await staleDialog
          .getByRole("button", { name: "Cancel" })
          .click({ timeout: 5_000 })
          .catch(() => {});
      }
      await openAccountMenu(page);
      await openChangePassword(page);
      const resp = await submitChange(page, TEMP_PASSWORD, OWNER_PASSWORD, OWNER_PASSWORD, 90_000);
      if (resp.ok()) {
        passwordState = "seed";
        return;
      }
      const alreadySeed = await page
        .getByText(/current password isn't right/i)
        .first()
        .isVisible()
        .catch(() => false);
      if (alreadySeed) {
        passwordState = "seed";
        return;
      }
      await page.waitForTimeout(3_000);
    } catch {
      await page.waitForTimeout(3_000);
    }
  }
  throw new Error(
    "could not restore the shared owner password to the seed constant — later sign-ins in this run will be rejected",
  );
}

test.describe("user profile menu and change password", () => {
  test("shows account info, rejects bad input, changes password, and restores the seed password", async ({
    page,
  }) => {
    // 480s: slow-engine slack plus the restore-seed best-effort in finally —
    // the lock-stale window in helpers.ts keys off this number.
    test.setTimeout(480_000);
    await signIn(page);
    passwordState = "seed";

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
    await submitChange(page, "WrongP@ssword999", TEMP_PASSWORD, TEMP_PASSWORD);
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
      passwordState = "unknown"; // may already be temp if a prior attempt died mid-window
      const changeResp = await submitChange(page, OWNER_PASSWORD, TEMP_PASSWORD, TEMP_PASSWORD);
      if (!changeResp.ok()) {
        throw new Error(`change-password to temp failed: HTTP ${changeResp.status()}`);
      }
      passwordState = "temp";
      await expect(page.getByText("Password changed.")).toBeVisible({ timeout: 30_000 });
      await expect(dialog).toBeHidden({ timeout: 30_000 });

      // --- 6. Sign out, then sign in with the NEW password ---
      await signOutViaMenu(page);
      await signInWith(page, TEMP_PASSWORD);

      // --- 7. Restore the documented seed password ---
      await openAccountMenu(page);
      dialog = await openChangePassword(page);
      const restoreResp = await submitChange(page, TEMP_PASSWORD, OWNER_PASSWORD, OWNER_PASSWORD);
      if (!restoreResp.ok()) {
        throw new Error(`restore to seed failed: HTTP ${restoreResp.status()}`);
      }
      passwordState = "seed";
      await expect(page.getByText("Password changed.")).toBeVisible({ timeout: 30_000 });
      await expect(dialog).toBeHidden({ timeout: 30_000 });
    } finally {
      try {
        if (passwordState !== "seed") {
          // The change whose assertion timed out may still be in flight — let
          // it settle before restoring, or the restore races it and concludes
          // the wrong thing about which password is live.
          if (lastChangeRequest) {
            await Promise.race([
              lastChangeRequest.catch(() => {}),
              new Promise((r) => setTimeout(r, 15_000)),
            ]);
          }
          await restoreSeedAfterAbort(page);
        }
      } finally {
        releaseCredentials();
      }
    }

    // --- 8. Seed password works again (state fully restored) ---
    await signOutViaMenu(page);
    await signIn(page);
  });
});
