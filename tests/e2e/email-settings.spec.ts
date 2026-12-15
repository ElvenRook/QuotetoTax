import { test, expect } from "@playwright/test";
import { signIn, gotoStable } from "./helpers";

/**
 * Settings → Email setup flow (Gmail / Outlook / Custom).
 *
 * Covers the client-side contract only: the provider presets, the pinned
 * server fields, the password field staying empty after load (secrets are
 * never sent to the browser) and the API never echoing a password. Saving is
 * deliberately not exercised here — it would point the shared test business at
 * a real SMTP host and break every later email send.
 */
test.describe("Settings → Email", () => {
  test.beforeEach(async ({ page }) => {
    await signIn(page);
  });

  test("shows the three provider choices with Gmail selected and no stored secret", async ({ page }) => {
    await gotoStable(page, "/settings/email");

    await expect(page.getByRole("heading", { name: "Email", level: 1 })).toBeVisible();
    const group = page.getByRole("radiogroup", { name: "Email provider" });
    await expect(group).toBeVisible();
    await expect(group.getByRole("radio")).toHaveCount(3);

    await expect(page.getByRole("radio", { name: /Gmail/ })).toBeChecked();
    await expect(page.getByRole("radio", { name: /Outlook/ })).not.toBeChecked();
    await expect(page.getByRole("radio", { name: /Custom/ })).not.toBeChecked();

    // Gmail pins the server: no editable host/port fields, and the password is
    // always blank on load (the API only reports `hasPassword`).
    await expect(page.locator("#email-pass")).toHaveAttribute("type", "password");
    await expect(page.locator("#email-pass")).toHaveValue("");
    await expect(page.locator("#smtp-host")).toHaveCount(0);

    // The test-email card is disabled until an account is saved.
    await expect(page.getByRole("button", { name: "Send test email" })).toBeDisabled();

    const res = await page.request.get("/api/settings/email");
    expect(res.ok()).toBe(true);
    const body = await res.json();
    expect(body.data.canEdit).toBe(true);
    expect(body.data.installerManaged).toBe(false);
    expect(JSON.stringify(body.data)).not.toContain("smtpPass");
    expect(JSON.stringify(body.data)).not.toContain("imapPass");
  });

  test("Outlook shows the SMTP AUTH caveat", async ({ page }) => {
    await gotoStable(page, "/settings/email");
    await page.getByText("Outlook", { exact: true }).click();
    await expect(page.getByText(/administrator to enable SMTP AUTH/i)).toBeVisible();
    await expect(page.locator("#smtp-host")).toHaveCount(0);
  });

  test("Custom reveals the editable server fields and IMAP settings", async ({ page }) => {
    await gotoStable(page, "/settings/email");
    await page.getByText("Custom", { exact: true }).click();

    await expect(page.locator("#smtp-host")).toBeVisible();
    await expect(page.locator("#smtp-port")).toBeVisible();
    await expect(page.locator("#smtp-security")).toBeVisible();

    // IMAP is optional and lives under Advanced; turning it on asks for a host.
    await page.locator("summary", { hasText: "Advanced settings" }).click();
    await expect(page.locator("#imap-host")).toHaveCount(0);
    await page.getByRole("checkbox", { name: /Connect with IMAP/i }).check();
    await expect(page.locator("#imap-host")).toBeVisible();
    await expect(page.locator("#imap-port")).toHaveValue("993");
  });
});
