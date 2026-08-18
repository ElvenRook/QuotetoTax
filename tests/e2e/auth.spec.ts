import { test, expect } from "@playwright/test";
import { signIn, gotoStable, fillStable, OWNER_EMAIL } from "./helpers";

test("sign-in shows an error for invalid credentials", async ({ page }) => {
  await gotoStable(page, "/auth/signin");
  await fillStable(page.locator("#email"), OWNER_EMAIL);
  await fillStable(page.locator("#password"), "WrongPass!2");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert")).toBeVisible();
  await expect(page).toHaveURL(/\/auth\/signin/);
});

test("sign-in succeeds and lands on the dashboard", async ({ page }) => {
  await signIn(page);
});

test("protected routes redirect to sign-in when signed out", async ({ page }) => {
  await gotoStable(page, "/clients");
  await expect(page).toHaveURL(/\/auth\/signin/);
});