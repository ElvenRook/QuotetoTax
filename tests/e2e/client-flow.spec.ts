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
  await expect(page.getByText(name)).toBeVisible();
  await expect(page.getByText(company)).toBeVisible();

  const row = page.locator("li", { hasText: name });
  await row.getByRole("link", { name: "Edit" }).click();
  await expect(page).toHaveURL(/\/clients\/[^/]+$/);
  await expect(page.locator("#c-name")).toHaveValue(name);
  await expect(page.locator("#c-company")).toHaveValue(company);

  const renamed = `${name} Renamed`;
  await fillStable(page.locator("#c-name"), renamed);
  await page.getByRole("button", { name: "Save changes" }).click();
  await expect(page).toHaveURL(/\/clients$/);
  await expect(page.getByText(renamed)).toBeVisible();
  await expectNoHorizontalOverflow(page);
});