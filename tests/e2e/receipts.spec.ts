import { test, expect } from "@playwright/test";
import {
  signIn,
  gotoStable,
  expectNoHorizontalOverflow,
  expectTapTargets,
  stamp,
} from "./helpers";

/** Minimal valid 1×1 PNG. compressImage() skips files under 200 KB, so this
 *  goes to the API untouched — the test exercises the real upload path without
 *  depending on canvas support in every browser project. */
const PNG_1X1 = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==",
  "base64",
);

/** The gallery/file input (the other hidden input is the camera one, whose
 *  accept list deliberately excludes PDF). */
const FILE_INPUT = 'input[type="file"][accept*="pdf"]';

/** Desktop shell controls intentionally use Button `sm` (36px); WCAG 2.5.5
 *  sizing is enforced on the mobile projects, as in shell.spec.ts. */
const MOBILE_PROJECTS = ["pixel-7", "galaxy-s8", "iphone-15"];

/** Card wrapper for one receipt, found via its unique filename. Several
 *  receipts may already exist in the shared e2e database, so never click a
 *  bare `.first()` delete button. */
function receiptCard(page: import("@playwright/test").Page, filename: string) {
  return page
    .getByText(filename, { exact: true })
    .locator("xpath=ancestor::div[contains(@class,'rounded-xl')][1]");
}

test("uploads a receipt, lists it, then deletes it", async ({ page }, testInfo) => {
  test.setTimeout(180_000);
  await signIn(page);
  await gotoStable(page, "/receipts");

  const filename = `e2e-receipt-${stamp()}.png`;
  await page.locator(FILE_INPUT).setInputFiles({
    name: filename,
    mimeType: "image/png",
    buffer: PNG_1X1,
  });

  const card = receiptCard(page, filename);
  await expect(card).toBeVisible({ timeout: 60_000 });
  await expect(card).toContainText("Pending");
  await expect(card.getByRole("button", { name: "Run OCR" })).toBeVisible();
  await expect(card.getByRole("button", { name: "Match" })).toBeVisible();

  await expectNoHorizontalOverflow(page);
  if (MOBILE_PROJECTS.includes(testInfo.project.name)) {
    await expectTapTargets(page);
  }

  await card.getByRole("button", { name: "Delete receipt" }).click();
  await expect(card).toHaveCount(0, { timeout: 60_000 });
});

test("a HEIC photo explains how to convert it instead of failing silently", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  await gotoStable(page, "/receipts");

  const filename = `e2e-iphone-${stamp()}.heic`;
  await page.locator(FILE_INPUT).setInputFiles({
    name: filename,
    mimeType: "image/heic",
    buffer: Buffer.from("not-a-real-heic"),
  });

  // Next.js renders an empty <div role="alert" id="__next-route-announcer__">;
  // the app's banner is a <p role="alert">, so target that element type.
  const alert = page.locator('p[role="alert"]').first();
  await expect(alert).toContainText(filename);
  await expect(alert).toContainText("HEIC photos aren't supported");
  await expect(alert).not.toContainText("All uploads failed");
  await expect(receiptCard(page, filename)).toHaveCount(0);
});

test("surfaces the real cause when an upload cannot reach the server", async ({ page }) => {
  test.setTimeout(180_000);
  await signIn(page);
  await gotoStable(page, "/receipts");

  const filename = `e2e-offline-${stamp()}.png`;
  // page.route() is unreliable for multipart fetches under WebKit's service
  // worker; taking the whole context offline forces a genuine fetch failure
  // through the same catch branch in every browser project.
  await page.context().setOffline(true);
  try {
    await page.locator(FILE_INPUT).setInputFiles({
      name: filename,
      mimeType: "image/png",
      buffer: PNG_1X1,
    });

    // Next.js renders an empty <div role="alert" id="__next-route-announcer__">;
    // the app's banner is a <p role="alert">, so target that element type.
    const alert = page.locator('p[role="alert"]').first();
    await expect(alert).toContainText(filename);
    await expect(alert).toContainText("Could not reach the server");
    await expect(alert).not.toContainText("All uploads failed");
    await expect(receiptCard(page, filename)).toHaveCount(0);
  } finally {
    await page.context().setOffline(false);
  }
});
