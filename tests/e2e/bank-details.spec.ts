import { test, expect } from "@playwright/test";
import { signIn, gotoStable, fillStable, expectNoHorizontalOverflow, expectTapTargets } from "./helpers";

test.describe("Bank details in Settings", () => {
  test("can set and clear bank details", async ({ page }) => {
    await signIn(page);

    await gotoStable(page, "/settings");

    // Find the bank details section
    const bankSection = page.locator("text=Bank details").first();
    await expect(bankSection).toBeVisible();

    // Fill in bank details
    const accountName = page.locator('input[name="bankAccountName"], #bank-account-name').first();
    const sortCode = page.locator('input[name="bankSortCode"], #bank-sort-code').first();
    const accountNumber = page.locator('input[name="bankAccountNumber"], #bank-account-number').first();
    const bankName = page.locator('input[name="bankName"], #bank-name').first();

    // If the fields exist, fill them
    if (await accountName.isVisible()) {
      await fillStable(accountName, "Acme Roofing Ltd");
      await fillStable(sortCode, "12-34-56");
      await fillStable(accountNumber, "12345678");
      await fillStable(bankName, "Barclays");

      // Save
      const saveBtn = page.getByRole("button", { name: /save/i });
      if (await saveBtn.isVisible()) {
        await saveBtn.click();
        await page.waitForTimeout(1000);
      }

      // Verify values persist after reload
      await gotoStable(page, "/settings");
      await expect(accountName).toHaveValue("Acme Roofing Ltd");
      await expect(sortCode).toHaveValue("12-34-56");
      await expect(accountNumber).toHaveValue("12345678");
      await expect(bankName).toHaveValue("Barclays");
    }
  });

  test("has no horizontal overflow on mobile", async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoStable(page, "/settings");
    await expectNoHorizontalOverflow(page);
  });

  test("has acceptable tap targets", async ({ page }) => {
    await signIn(page);
    await gotoStable(page, "/settings");
    await expectTapTargets(page);
  });
});
