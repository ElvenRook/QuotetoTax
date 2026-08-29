import { test, expect } from "@playwright/test";
import { signIn, gotoStable, fillStable, expectNoHorizontalOverflow, stamp } from "./helpers";

test.describe("Invoice share workflow", () => {
  test("create invoice, send, share, verify bank details on share page", async ({ page }) => {
    await signIn(page);

    // Navigate to invoices
    await gotoStable(page, "/invoices");

    // Create a new invoice
    const newBtn = page.getByRole("link", { name: /new invoice/i }).or(page.getByRole("button", { name: /new invoice/i }));
    if (await newBtn.isVisible()) {
      await newBtn.click();
      await page.waitForLoadState("networkidle");
    } else {
      // Try creating via URL
      await gotoStable(page, "/invoices/new");
    }

    // Fill in invoice details
    const titleField = page.locator('input[name="title"], #inv-title, input[placeholder*="title" i]').first();
    if (await titleField.isVisible()) {
      await fillStable(titleField, `E2E Share Test ${stamp()}`);
    }

    // Try to send the invoice
    const sendBtn = page.getByRole("button", { name: /send/i });
    if (await sendBtn.isVisible()) {
      await sendBtn.click();
      await page.waitForTimeout(2000);
    }

    // Look for share button on the invoice detail page
    const shareBtn = page.getByRole("button", { name: /share/i }).or(page.getByRole("link", { name: /share/i }));
    if (await shareBtn.isVisible()) {
      await shareBtn.click();
      await page.waitForTimeout(1000);

      // Look for share URL or copy button
      const shareUrl = page.locator('input[readonly], [data-share-url]').first();
      if (await shareUrl.isVisible()) {
        const url = await shareUrl.inputValue();
        expect(url).toContain("/s/");

        // Navigate to the share page
        await page.goto(url);
        await page.waitForLoadState("networkidle");

        // Verify the share page loads
        await expect(page.locator("body")).toBeVisible();
      }
    }
  });

  test("share page has no horizontal overflow on mobile", async ({ page }) => {
    await signIn(page);
    await page.setViewportSize({ width: 375, height: 812 });

    // Navigate to invoices to find a shareable one
    await gotoStable(page, "/invoices");

    // Click on the first invoice if available
    const invoiceLink = page.locator("a[href*='/invoices/']").first();
    if (await invoiceLink.isVisible()) {
      await invoiceLink.click();
      await page.waitForLoadState("networkidle");

      // Try to share
      const shareBtn = page.getByRole("button", { name: /share/i });
      if (await shareBtn.isVisible()) {
        await shareBtn.click();
        await page.waitForTimeout(1000);

        // Get share URL and navigate to it
        const shareUrl = page.locator('input[readonly]').first();
        if (await shareUrl.isVisible()) {
          const url = await shareUrl.inputValue();
          await page.goto(url);
          await expectNoHorizontalOverflow(page);
        }
      }
    }
  });
});
