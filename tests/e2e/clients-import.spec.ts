import { test, expect } from "@playwright/test";
import { signIn, gotoStable, fillStable, stamp } from "./helpers";

function makeCsv(names: string[]) {
  const rows = names.map((n) => `${n},${n.toLowerCase().replace(/\s+/g, "")}@example.com,0117 496 0000`);
  return `Name,Email,Phone\n${rows.join("\n")}`;
}

test("imports clients from a CSV file in one flow", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);

  await gotoStable(page, "/clients");
  await page.getByRole("button", { name: "Import CSV" }).click();

  const s = stamp();
  const nameA = `CSV A ${s}`;
  const nameB = `CSV B ${s}`;
  const csv = makeCsv([nameA, nameB]);

  await page.locator('input[type="file"]').setInputFiles({
    name: "clients.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv, "utf-8"),
  });

  // Auto-mapped preview: both rows are valid and ready.
  await expect(page.getByText("2 ready to import")).toBeVisible();
  await expect(page.getByText(/Rows that need fixing/)).toHaveCount(0);

  await page.getByRole("button", { name: /Import 2 clients/ }).click();
  await expect(page.getByText(/Imported 2 clients/)).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();

  // The list refreshed — the imported clients are searchable.
  await fillStable(page.getByLabel("Search clients"), nameA);
  await expect(page.getByRole("heading", { name: nameA })).toBeVisible();
});

test("flags bad rows and imports only the valid ones", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);

  await gotoStable(page, "/clients");
  await page.getByRole("button", { name: "Import CSV" }).click();

  const s = stamp();
  const good = `CSV Good ${s}`;
  const csv = `Name,Email,Phone\n${good},good-${s.toLowerCase().replace(/\s+/g, "")}@example.com,0117 496 0000\n,missing-name@example.com,0117 496 0000\n`;

  await page.locator('input[type="file"]').setInputFiles({
    name: "clients.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv, "utf-8"),
  });

  await expect(page.getByText("1 ready to import")).toBeVisible();
  await expect(page.getByText("1 need fixing")).toBeVisible();
  await expect(page.getByText(/Row 3 — Client name is required/)).toBeVisible();

  await page.getByRole("button", { name: /Import 1 client/ }).click();
  await expect(page.getByText(/Imported 1 client/)).toBeVisible();
});

test("maps unknown columns to new custom fields and stores their values", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);

  await gotoStable(page, "/clients");
  await page.getByRole("button", { name: "Import CSV" }).click();

  const s = stamp();
  const name = `CSV Custom ${s}`;
  const fieldName = `Facebook ${s}`;
  const csv = `Name,Email,Website,${fieldName}\n${name},custom-${s.toLowerCase().replace(/\s+/g, "")}@example.com,acme.example.com,facebook.com/acme`;

  await page.locator('input[type="file"]').setInputFiles({
    name: "clients.csv",
    mimeType: "text/csv",
    buffer: Buffer.from(csv, "utf-8"),
  });

  // Website auto-maps; the unknown column becomes a new custom field.
  await expect(page.getByText("1 ready to import")).toBeVisible();
  await page.getByLabel(`Map column "${fieldName}" to`).selectOption({ value: `new:${fieldName}` });
  await expect(page.getByText(`New field: ${fieldName}`, { exact: false })).toBeVisible();

  await page.getByRole("button", { name: /Import 1 client/ }).click();
  await expect(page.getByText(/Imported 1 client/)).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();

  // The field exists and the values landed on the client's edit page.
  await fillStable(page.getByLabel("Search clients"), name);
  await expect(page.getByRole("heading", { name })).toBeVisible();
  const row = page.locator("li", { hasText: name }).first();
  await row.getByRole("link", { name: "Edit" }).click();
  await expect(page).toHaveURL(/\/clients\/[^/]+$/);
  await expect(page.locator("#c-name")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText("Extra details")).toBeVisible({ timeout: 30_000 });
  await expect(page.getByLabel(`${fieldName}(optional)`)).toHaveValue("facebook.com/acme");
  await expect(page.getByLabel(/Website/)).toHaveValue("https://acme.example.com");
});

test("imports line-per-field scraper text via paste mode", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);

  await gotoStable(page, "/clients");
  await page.getByRole("button", { name: "Import CSV" }).click();
  await page.getByRole("tab", { name: "Paste text" }).click();

  const s = stamp();
  const nameA = `Scrape A ${s}`;
  const nameB = `Scrape B ${s}`;
  const text = [
    nameA,
    "http://www.crawleyplumbers.co.uk/",
    "07846 750359",
    "36 The Mdw, Crawley RH10 3RQ",
    "N/A",
    "N/A",
    `scrape-a-${s.toLowerCase().replace(/\s+/g, "")}@example.com`,
    "Facebook: https://www.facebook.com/SafeGasHeatingPlumbing",
    nameB,
    "https://coastaldrains.co.uk/",
    "01903 766353",
    "Unit 3, Wayside, Sompting, Lancing BN15 8SW",
    "N/A",
    "N/A",
    "N/A",
    "Facebook: https://www.facebook.com/tr",
  ].join("\n");

  await fillStable(page.getByLabel("Paste your scraped text"), text);

  // The server guesses 8 lines per client and auto-maps name/website/mobile.
  await expect(page.getByText("2 ready to import")).toBeVisible();
  await expect(page.getByLabel("Lines per client")).toHaveValue("8");

  await page.getByRole("button", { name: /Import 2 clients/ }).click();
  await expect(page.getByText(/Imported 2 clients/)).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();

  // N/A dropped, labels stripped, values stored on the client's edit page.
  await fillStable(page.getByLabel("Search clients"), nameA);
  await expect(page.getByRole("heading", { name: nameA })).toBeVisible();
  const row = page.locator("li", { hasText: nameA }).first();
  await row.getByRole("link", { name: "Edit" }).click();
  await expect(page).toHaveURL(/\/clients\/[^/]+$/);
  await expect(page.locator("#c-name")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#c-mobile")).toBeVisible({ timeout: 30_000 });
  await expect(page.locator("#c-mobile")).toHaveValue("07846 750359");
  await expect(page.getByLabel(/Website/)).toHaveValue("http://www.crawleyplumbers.co.uk/");
  await expect(page.getByLabel("Facebook(optional)")).toHaveValue("https://www.facebook.com/SafeGasHeatingPlumbing");
});