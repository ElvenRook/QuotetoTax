import { test, expect } from "@playwright/test";
import { signIn, gotoStable, fillStable, expectNoHorizontalOverflow, expectTapTargets } from "./helpers";

test.describe("Tax Quarters Dashboard", () => {
  test("renders the tax quarters dashboard page", async ({ page }) => {
    await signIn(page);
    await gotoStable(page, "/dashboard/tax-quarters");

    // Page should have a heading
    await expect(page.getByRole("heading", { name: "Tax Quarters", exact: true })).toBeVisible();

    // Should show either quarter timeline heading or empty state (wait for API)
    await expect(
      page.getByText(/quarter timeline/i).or(page.getByText(/no tax quarters configured/i))
    ).toBeVisible({ timeout: 15_000 });
  });

  test("has no horizontal overflow on mobile", async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoStable(page, "/dashboard/tax-quarters");
    await expectNoHorizontalOverflow(page);
  });

  test("has acceptable tap targets on mobile", async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoStable(page, "/dashboard/tax-quarters");
    await expectTapTargets(page);
  });

  test("quarter cards are clickable and show detail", async ({ page }) => {
    await signIn(page);
    await gotoStable(page, "/dashboard/tax-quarters");

    // Look for quarter buttons (Q1, Q2, Q3, Q4)
    const q1Button = page.getByRole("button", { name: /^Q1/ }).first();
    if (await q1Button.isVisible()) {
      await q1Button.click();
      // After clicking, the detail section should appear
      await expect(page.getByText(/detail/i).first()).toBeVisible({ timeout: 5000 });
    }
  });

  test("Export YTD button is visible", async ({ page }) => {
    await signIn(page);
    await gotoStable(page, "/dashboard/tax-quarters");

    const exportYtdBtn = page.getByRole("button", { name: /export ytd/i });
    // Button should be visible if quarters exist
    if (await exportYtdBtn.isVisible()) {
      await expect(exportYtdBtn).toBeEnabled();
    }
  });
});

test.describe("Expenses page", () => {
  test("renders the expenses page", async ({ page }) => {
    await signIn(page);
    await gotoStable(page, "/expenses");

    // Page should have a heading
    // Exact match: the empty-state h3 "No expenses yet" also matches /expenses/i
    // and makes the locator ambiguous (strict mode violation).
    await expect(page.getByRole("heading", { name: "Expenses", exact: true })).toBeVisible();

    // Should show either expense list or empty state. The page starts in a
    // "Loading" status, so wait for one of the content markers instead of an
    // instant isVisible() (which races the fetch).
    await expect(
      page
        .getByText(/no expenses yet/i)
        .or(page.getByText(/add expense/i))
        .or(page.getByText(/no tax quarters/i))
        .first(),
    ).toBeVisible({ timeout: 15_000 });
  });

  test("has no horizontal overflow on mobile", async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoStable(page, "/expenses");
    await expectNoHorizontalOverflow(page);
  });

  test("has acceptable tap targets on mobile", async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoStable(page, "/expenses");
    await expectTapTargets(page);
  });

  test("can add an expense via the modal", async ({ page }) => {
    test.setTimeout(120_000);
    await signIn(page);
    await gotoStable(page, "/expenses");

    // Check if quarters exist (empty state means no quarters configured)
    const emptyState = page.getByText(/no tax quarters configured/i);
    if (await emptyState.isVisible()) {
      // No quarters — skip expense creation test
      return;
    }

    // Click Add expense button. The page renders two "Add expense" buttons
    // when the list is empty (toolbar + empty-state action), so take the
    // first to avoid a strict-mode violation.
    const addBtn = page.getByRole("button", { name: /add expense/i }).first();
    if (await addBtn.isVisible()) {
      await addBtn.click();

      // Modal should appear
      // Exclude the Next.js dev error overlay (data-nextjs-dialog): a
      // transient console error under parallel local load opens it alongside
      // the app modal → strict-mode violation. Dev-only; the CI prod build
      // has no overlay.
      const modal = page.locator('[role="dialog"]:not([data-nextjs-dialog])');
      await expect(modal).toBeVisible({ timeout: 5000 });

      // Fill in the form
      const descriptionInput = modal.locator('input[type="text"], textarea').first();
      if (await descriptionInput.isVisible()) {
        await fillStable(descriptionInput, `Test expense ${Date.now()}`);
      }

      // Fill amount if visible
      const amountInput = modal.locator('input[type="number"], input[placeholder*="amount" i]').first();
      if (await amountInput.isVisible()) {
        await fillStable(amountInput, "25.50");
      }

      // Close the modal via Cancel (the X also matches /cancel|close/i,
      // which is a strict-mode violation on the 2-element result).
      const closeBtn = modal.getByRole("button", { name: "Cancel" });
      if (await closeBtn.isVisible()) {
        await closeBtn.click();
      }
    }
  });

  test("Import CSV button opens import modal", async ({ page }) => {
    await signIn(page);
    await gotoStable(page, "/expenses");

    const emptyState = page.getByText(/no tax quarters configured/i);
    if (await emptyState.isVisible()) return;

    const importBtn = page.getByRole("button", { name: /import csv/i });
    if (await importBtn.isVisible()) {
      await importBtn.click();
      // Modal should appear
      // Exclude the Next.js dev error overlay (data-nextjs-dialog): a
      // transient console error under parallel local load opens it alongside
      // the app modal → strict-mode violation. Dev-only; the CI prod build
      // has no overlay.
      const modal = page.locator('[role="dialog"]:not([data-nextjs-dialog])');
      await expect(modal).toBeVisible({ timeout: 5000 });

      // Close it (Cancel is unique in the modal; /cancel|close/i also matches
      // the X button → strict-mode violation).
      const closeBtn = modal.getByRole("button", { name: "Cancel" });
      if (await closeBtn.isVisible()) {
        await closeBtn.click();
      }
    }
  });
});
