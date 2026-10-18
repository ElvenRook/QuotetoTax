import { test, expect } from "@playwright/test";
import { signIn, gotoStable, gotoNewQuote, fillStable, expectNoHorizontalOverflow, stamp } from "./helpers";

test("quick-added client with a phone enables WhatsApp on the quotation", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const s = stamp();
  const clientName = `WA Quick ${s}`;
  const quoteTitle = `WA Quote ${s}`;

  await gotoNewQuote(page);
  await fillStable(page.locator("#q-title"), quoteTitle);
  await fillStable(page.locator("#q-desc"), "WA quick-add job description");

  await page.getByRole("button", { name: "Select a client" }).click();
  await page.getByRole("button", { name: /Add a new client/ }).click();
  await fillStable(page.getByLabel("Client name"), clientName);
  await fillStable(page.getByLabel("Client phone"), "+44 7700 900123");
  await page.getByRole("button", { name: "Add and select" }).click();

  await expect(page.getByText("+44 7700 900123")).toBeVisible();

  await fillStable(page.locator("#site-a1"), "12 E2E Street");
  await fillStable(page.locator("#site-city"), "Bristol");
  await fillStable(page.locator("#site-pc"), "BS1 4DJ");
  await fillStable(page.locator("#site-contact"), "Site manager");
  await fillStable(page.locator("#start"), "2026-09-01");
  await fillStable(page.locator("#complete"), "2026-09-30");
  await fillStable(page.locator("#workers"), "1");
  await fillStable(page.locator("#manhours"), "8");
  await fillStable(page.locator("#hours"), "08:00 - 17:00");
  await fillStable(page.locator("#sched"), "Access via front door");

  await page.getByRole("button", { name: "3. Line items" }).click();
  await page.getByRole("button", { name: "Add line" }).click();
  await fillStable(page.getByLabel("Description"), "WA item");
  await fillStable(page.getByLabel("Quantity"), "1");
  await fillStable(page.getByLabel("Unit cost"), "25");

  await page.getByRole("button", { name: "6. Review" }).click();
  await expect(page.getByRole("button", { name: "WhatsApp" })).toBeEnabled();
  await expect(page.getByText("Add a phone number on the Client step of this quotation to share via WhatsApp.")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});

test("add a phone to an existing client from the quotation editor", async ({ page }) => {
  test.setTimeout(300_000);
  await signIn(page);
  const s = stamp();
  const clientName = `WA Inline ${s}`;
  const quoteTitle = `WA Inline Quote ${s}`;

  await gotoStable(page, "/clients/new");
  await fillStable(page.locator("#c-name"), clientName);
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(page).toHaveURL(/\/clients$/);

  await gotoNewQuote(page);
  await fillStable(page.locator("#q-title"), quoteTitle);
  await fillStable(page.locator("#q-desc"), "WA inline-phone job description");

  await page.getByRole("button", { name: "Select a client" }).click();
  await fillStable(page.getByLabel("Search clients"), clientName);
  await page.getByRole("button", { name: new RegExp(clientName) }).click();

  await fillStable(page.getByLabel("Client phone"), "+44 7700 900456");
  await page.getByRole("button", { name: "Save" }).click();
  await expect(page.getByText("+44 7700 900456")).toBeVisible();

  await fillStable(page.locator("#site-a1"), "12 E2E Street");
  await fillStable(page.locator("#site-city"), "Bristol");
  await fillStable(page.locator("#site-pc"), "BS1 4DJ");
  await fillStable(page.locator("#site-contact"), "Site manager");
  await fillStable(page.locator("#start"), "2026-09-01");
  await fillStable(page.locator("#complete"), "2026-09-30");
  await fillStable(page.locator("#workers"), "1");
  await fillStable(page.locator("#manhours"), "8");
  await fillStable(page.locator("#hours"), "08:00 - 17:00");
  await fillStable(page.locator("#sched"), "Access via front door");

  await page.getByRole("button", { name: "3. Line items" }).click();
  await page.getByRole("button", { name: "Add line" }).click();
  await fillStable(page.getByLabel("Description"), "WA inline item");
  await fillStable(page.getByLabel("Quantity"), "1");
  await fillStable(page.getByLabel("Unit cost"), "30");

  await page.getByRole("button", { name: "6. Review" }).click();
  await expect(page.getByRole("button", { name: "WhatsApp" })).toBeEnabled();
  await expect(page.getByText("Add a phone number on the Client step of this quotation to share via WhatsApp.")).toHaveCount(0);
  await expectNoHorizontalOverflow(page);
});