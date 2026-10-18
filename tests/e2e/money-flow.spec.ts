import { test, expect } from "@playwright/test";
import { signIn, gotoStable, gotoNewQuote, fillStable, expectNoHorizontalOverflow, stamp, awaitQuoteAutosave } from "./helpers";

test("money-flow journey: client → quotation → accepted → invoice → paid in full", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const s = stamp();
  const clientName = `E2E Flow ${s}`;
  const quoteTitle = `E2E Quote ${s}`;

  await gotoStable(page, "/clients/new");
  await fillStable(page.locator("#c-name"), clientName);
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(page).toHaveURL(/\/clients$/);

  await gotoNewQuote(page);
  await fillStable(page.locator("#q-title"), quoteTitle);
  await fillStable(page.locator("#q-desc"), "E2E journey job description");

  await page.getByRole("button", { name: "Select a client" }).click();
  await fillStable(page.getByLabel("Search clients"), clientName);
  await page.getByRole("button", { name: new RegExp(clientName) }).click();
  await expect(page.getByText(clientName)).toBeVisible();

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
  await fillStable(page.getByLabel("Description"), "E2E material item");
  await fillStable(page.getByLabel("Quantity"), "2");
  await fillStable(page.getByLabel("Unit cost"), "50");
  await expect(page.getByLabel("Description")).toHaveValue("E2E material item");

  // MoneyInput commits on blur: wait for that edit's autosave to land before
  // the status blitz — accept-to-job snapshots the lines as they are server-side.
  await awaitQuoteAutosave(page, '"unitCostPence":5000');

  await page.getByRole("button", { name: "Mark as sent" }).click();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Sent", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Mark accepted" }).click();
  await expect(page.getByText("Accepted", { exact: true })).toBeVisible();

  // Invoices are created from the job now: accept the quotation to a job,
  // then convert the job to an invoice (jobs flow replaces /invoices/new).
  await page.getByRole("button", { name: "Accept to job" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/jobs\/[^/]+$/);

  await page.getByRole("button", { name: "Create invoice" }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Create", exact: true }).click();
  await expect(page).toHaveURL(/\/invoices\/[^/]+$/);

  await page.getByRole("button", { name: "Send invoice" }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByLabel("Payment amount")).toBeVisible();

  // The invoice total depends on the business's material markup setting
  // (0% on a fresh DB, 25% on the shared Neon test DB), so never hardcode
  // the amount — read the outstanding balance and pay exactly that.
  // Overpayments are rejected server-side.
  const outstandingText = await page.getByText(/still outstanding/).textContent();
  const outstanding = outstandingText?.match(/£([\d,]+\.\d{2})\s+still outstanding/)?.[1];
  expect(outstanding, "outstanding balance should be visible before payment").toBeTruthy();
  await fillStable(page.getByLabel("Payment amount"), outstanding!.replace(/,/g, ""));
  await page.getByLabel("Payment amount").press("Tab");
  await expect(page.getByRole("button", { name: "Record payment" })).toBeEnabled();
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(/Paid in full on/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Record payment" })).toBeHidden();
  await expectNoHorizontalOverflow(page);
});