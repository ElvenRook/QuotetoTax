import { test, expect } from "@playwright/test";
import { signIn, gotoStable, gotoNewQuote, fillStable, expectNoHorizontalOverflow, stamp, openSettingsSection, awaitQuoteAutosave } from "./helpers";

test.describe("Invoice share workflow", () => {
  test("create invoice via job, send, share, verify share page and bank details", async ({ page }) => {
    // 360s: the galaxy-s8 attempt in 36322349784 reached the share POST with
    // the old 300s cap already spent on stalled navigation steps.
    test.setTimeout(360_000);
    await signIn(page);
    const s = stamp();

    // Bank details configured here show up on the public share page.
    await gotoStable(page, "/settings");
    await openSettingsSection(page, "Bank details");
    await fillStable(page.locator("#bankAccountName"), "Acme Roofing Ltd");
    await fillStable(page.locator("#bankSortCode"), "12-34-56");
    await fillStable(page.locator("#bankAccountNumber"), "12345678");
    await fillStable(page.locator("#bankName"), "Barclays");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByText("Settings saved.")).toBeVisible();

    // Client → quotation → sent → accepted.
    const clientName = `E2E Share ${s}`;
    await gotoStable(page, "/clients/new");
    await fillStable(page.locator("#c-name"), clientName);
    await page.getByRole("button", { name: "Add client" }).click();
    await expect(page).toHaveURL(/\/clients$/);

  await gotoNewQuote(page);
  await fillStable(page.locator("#q-title"), `E2E Share Quote ${s}`);
  await fillStable(page.locator("#q-desc"), "E2E share journey job description");

    await page.getByRole("button", { name: "Select a client" }).click();
    await fillStable(page.getByLabel("Search clients"), clientName);
    await page.getByRole("button", { name: new RegExp(clientName) }).click();

    await fillStable(page.locator("#site-a1"), "12 E2E Street");
    await fillStable(page.locator("#site-city"), "Bristol");
    await fillStable(page.locator("#site-pc"), "BS1 4DJ");
    await fillStable(page.locator("#site-contact"), "Site manager");
    await fillStable(page.locator("#start"), "2026-09-01");
    await fillStable(page.locator("#complete"), "2026-09-30");
    await fillStable(page.locator("#workers"), "2");
    await fillStable(page.locator("#manhours"), "16");
    await fillStable(page.locator("#hours"), "08:00 - 17:00");
    await fillStable(page.locator("#sched"), "Access via rear gate");
    await page.getByRole("button", { name: "3. Line items" }).click();

    await page.getByRole("button", { name: "Add line" }).click();
    await fillStable(page.getByLabel("Description"), "E2E share item");
    await fillStable(page.getByLabel("Quantity"), "1");
    await fillStable(page.getByLabel("Unit cost"), "50");

    // MoneyInput commits on blur: wait for that edit's autosave to land before
    // the status blitz — accept-to-job snapshots the lines as they are server-side.
    await awaitQuoteAutosave(page, '"unitCostPence":5000');

    await page.getByRole("button", { name: "Mark as sent" }).click();
    await page.getByRole("button", { name: "Send" }).click();
    await expect(page.getByText("Sent", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Mark accepted" }).click();
    await expect(page.getByText("Accepted", { exact: true })).toBeVisible();

    // Accepted quotation → job → invoice (invoices are created from jobs).
    await page.getByRole("button", { name: "Accept to job" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Create", exact: true }).click();
    await expect(page).toHaveURL(/\/jobs\/[^/]+$/);

    await page.getByRole("button", { name: "Create invoice" }).click();
    await page.getByRole("alertdialog").getByRole("button", { name: "Create", exact: true }).click();
    await expect(page).toHaveURL(/\/invoices\/[^/]+$/);

    const invNumMatch = await page
      .locator("p", { hasText: /INV-\d+-\d+/ })
      .first()
      .textContent();
    expect(invNumMatch).toBeTruthy();
    const invNum = (invNumMatch ?? "").match(/INV-\d+-\d+/)![0];

    await page.getByRole("button", { name: "Send invoice" }).click();
    await page.getByRole("button", { name: "Send", exact: true }).click();
    await expect(page.getByLabel("Payment amount")).toBeVisible();

    // Create the public share link (same endpoint the Copy link button uses).
    const invoiceId = new URL(page.url()).pathname.split("/").pop()!;
    const shareRes = await page.request.post(`/api/invoices/${invoiceId}/share`);
    expect(shareRes.ok()).toBe(true);
    const shareBody = await shareRes.json();
    const shareUrl = new URL(shareBody.data.share.url, "http://localhost:3100").href;

    // Desktop: share page renders the invoice, line item and bank details.
    await gotoStable(page, shareUrl);
    await expect(page.getByRole("heading", { level: 1 })).toContainText(invNum);
    await expect(page.getByText("E2E share item")).toBeVisible();
    await expect(page.getByText("12-34-56")).toBeVisible();
    await expect(page.getByRole("link", { name: "Download PDF" })).toHaveAttribute(
      "href",
      /\/api\/share\/[^/]+\/pdf/,
    );

    // Mobile: share page has no horizontal overflow.
    await page.setViewportSize({ width: 375, height: 812 });
    await gotoStable(page, shareUrl);
    await expectNoHorizontalOverflow(page);
  });
});
