import { test, expect } from "@playwright/test";
import { signIn, gotoStable, fillStable, expectNoHorizontalOverflow, stamp } from "./helpers";

test("create a client, then edit it with prefilled values", async ({ page }) => {
  await signIn(page);
  const name = `E2E Client ${stamp()}`;
  const company = `E2E Co ${stamp()}`;

  await gotoStable(page, "/clients/new");
  await fillStable(page.locator("#c-name"), name);
  await fillStable(page.locator("#c-company"), company);
  await page.getByRole("button", { name: "Add client" }).click();
  await expect(page).toHaveURL(/\/clients$/);
  // After redirect the list loads asynchronously; search for the exact name
  // to ensure the client is present regardless of pagination or sort order.
  await fillStable(page.getByLabel("Search clients"), name);
  await expect(page.getByRole("heading", { name })).toBeVisible({ timeout: 30_000 });
  await expect(page.getByText(company)).toBeVisible({ timeout: 30_000 });

  const row = page.locator("li", { hasText: name });
  await row.getByRole("link", { name: "Edit" }).click();
  await expect(page).toHaveURL(/\/clients\/[^/]+$/);
  await expect(page.locator("#c-name")).toHaveValue(name);
  await expect(page.locator("#c-company")).toHaveValue(company);

  const renamed = `${name} Renamed`;
  await fillStable(page.locator("#c-name"), renamed);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/clients$/);
  await fillStable(page.getByLabel("Search clients"), renamed);
  await expect(page.getByText(renamed)).toBeVisible({ timeout: 30_000 });
  await expectNoHorizontalOverflow(page);
});