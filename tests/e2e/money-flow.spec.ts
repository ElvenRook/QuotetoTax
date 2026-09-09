import { test, expect } from "@playwright/test";
import { signIn, gotoStable, fillStable, expectNoHorizontalOverflow, stamp } from "./helpers";

test("money-flow journey: client → quotation → accepted → invoice → paid in full", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  const s = stamp();
  const clientName = `E2E Flow ${s}`;
  const quoteTitle = `E2E Quote ${s}`;

  await gotoStable(page, "/clients/new");
  await fillStable(page.locator("#c-name"), clientName);
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(page).toHaveURL(/\/clients$/);

  await gotoStable(page, "/quotations/new");
  await expect(page.locator("#q-title")).toBeVisible();
  await fillStable(page.locator("#q-title"), quoteTitle);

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

  await page.getByRole("button", { name: "Mark as sent" }).click();
  await page.getByRole("button", { name: "Send" }).click();
  await expect(page.getByText("Sent", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Mark accepted" }).click();
  await expect(page.getByText("Accepted", { exact: true })).toBeVisible();

  await gotoStable(page, "/invoices/new");
  const select = page.locator("select");
  await expect(select).toBeVisible();
  const option = page.locator("select option", { hasText: quoteTitle });
  await expect(option).toHaveCount(1);
  const value = await option.getAttribute("value");
  await select.selectOption(value!);
  await page.getByRole("button", { name: "Create invoice" }).click();
  await expect(page).toHaveURL(/\/invoices\/[^/]+$/);

  await page.getByRole("button", { name: "Send invoice" }).click();
  await page.getByRole("button", { name: "Send", exact: true }).click();
  await expect(page.getByLabel("Payment amount")).toBeVisible();

  await fillStable(page.getByLabel("Payment amount"), "250");
  await page.getByLabel("Payment amount").press("Tab");
  await expect(page.getByRole("button", { name: "Record payment" })).toBeEnabled();
  await page.getByRole("button", { name: "Record payment" }).click();
  await expect(page.getByText(/Paid in full on/)).toBeVisible({ timeout: 60_000 });
  await expect(page.getByRole("button", { name: "Record payment" })).toBeHidden();
  await expectNoHorizontalOverflow(page);
});