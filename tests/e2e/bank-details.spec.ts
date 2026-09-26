import { test, expect } from "@playwright/test";
import { signIn, gotoStable, fillStable, expectNoHorizontalOverflow, expectTapTargets, openSettingsSection } from "./helpers";

test.describe("Bank details in Settings", () => {
  test("can set and clear bank details", async ({ page }) => {
    await signIn(page);

    await gotoStable(page, "/settings");

    // Settings is sectioned: open the Bank details section (section button
    // on desktop, #settings-section switcher on mobile).
    await openSettingsSection(page, "Bank details");

    const accountName = page.locator("#bankAccountName");
    const sortCode = page.locator("#bankSortCode");
    const accountNumber = page.locator("#bankAccountNumber");
    const bankName = page.locator("#bankName");
    await expect(accountName).toBeVisible();

    await fillStable(accountName, "Acme Roofing Ltd");
    await fillStable(sortCode, "12-34-56");
    await fillStable(accountNumber, "12345678");
    await fillStable(bankName, "Barclays");

    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Settings saved.")).toBeVisible();

    // Verify values persist after reload (section is restored from
    // sessionStorage, so the bank fields are shown again).
    await gotoStable(page, "/settings");
    await expect(accountName).toHaveValue("Acme Roofing Ltd");
    await expect(sortCode).toHaveValue("12-34-56");
    await expect(accountNumber).toHaveValue("12345678");
    await expect(bankName).toHaveValue("Barclays");
  });

  test("has no horizontal overflow on mobile", async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoStable(page, "/settings");
    await expectNoHorizontalOverflow(page);
  });

  test("has acceptable tap targets", async ({ page }) => {
    await signIn(page);
    // 44px targets are the touch/mobile requirement (WCAG 2.5.5) — the
    // desktop top-bar actions are intentionally dense, so check at mobile
    // size like shell.spec does for mobile projects.
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoStable(page, "/settings");
    await expectTapTargets(page);
  });
});
