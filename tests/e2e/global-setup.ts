import { chromium, type FullConfig } from "@playwright/test";
import { Client } from "pg";
import {
  OWNER_EMAIL,
  OWNER_PASSWORD,
  currentTotp,
  secretFromOtpauthUri,
  writeOwnerTotpSecret,
} from "./helpers";
import { snapshotOwnerMfa } from "./mfa-snapshot";

/**
 * Clear the owner's MFA state so every run enrols a fresh authenticator.
 *
 * MFA is mandatory and there is no test bypass, so the harness has to own the
 * seed account's authenticator. Leaving a previous run's TOTP secret behind
 * would make enrolment (`TOTP_ALREADY_ENABLED`) and sign-in (unknown secret)
 * non-deterministic. `snapshotOwnerMfa` captures the current factor first and
 * `globalTeardown` restores it after the run, so locally (where this database
 * is shared with the :3000 dev server) E2E stops invalidating the developer's
 * own authenticator entry. This touches only the seed owner on the dedicated
 * e2e database — never credentials or business data.
 */
async function resetOwnerMfa(): Promise<void> {
  const url = process.env.DATABASE_URL?.replace("-pooler.", ".");
  if (!url) throw new Error("globalSetup: DATABASE_URL is required to reset the owner's MFA state");
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await client.query(
      'DELETE FROM "twoFactor" WHERE "userId" = (SELECT id FROM "User" WHERE email = $1)',
      [OWNER_EMAIL],
    );
    await client.query('UPDATE "User" SET "twoFactorEnabled" = false WHERE email = $1', [OWNER_EMAIL]);
  } finally {
    await client.end();
  }
}

/** Sign in with the seed owner and enrol a real TOTP authenticator via the
 *  public API, persisting the secret where workers can read it. */
async function signInAndEnroll(page: import("@playwright/test").Page, url: string): Promise<void> {
  await page.goto(url + "/auth/signin", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForTimeout(500);
  const email = page.locator("#email");
  const pwd = page.locator("#password");
  for (let i = 0; i < 5; i++) {
    await email.fill(OWNER_EMAIL);
    await pwd.fill(OWNER_PASSWORD);
    await page.waitForTimeout(400);
    if ((await email.inputValue()) === OWNER_EMAIL && (await pwd.inputValue()) === OWNER_PASSWORD) break;
  }
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
  // No authenticator yet → the app's MFA guard sends us straight to enrolment.
  await page.waitForURL("**/auth/setup-2fa", { timeout: 60_000 });

  const enable = await page.request.post(url + "/api/auth/two-factor/enable", {
    headers: { Origin: url },
    data: { password: OWNER_PASSWORD },
  });
  if (!enable.ok()) {
    throw new Error(`globalSetup: TOTP enrolment failed (${enable.status()}): ${await enable.text()}`);
  }
  const enrolment = (await enable.json()) as { totpURI?: string };
  if (!enrolment.totpURI) throw new Error("globalSetup: enrolment response had no totpURI");
  const secret = secretFromOtpauthUri(enrolment.totpURI);
  if (!secret) throw new Error("globalSetup: enrolment totpURI had no secret");
  writeOwnerTotpSecret(secret);

  // Never submit a code that would expire mid-request.
  const msLeft = 30_000 - (Date.now() % 30_000);
  if (msLeft < 3_000) await page.waitForTimeout(msLeft + 250);
  const verify = await page.request.post(url + "/api/auth/two-factor/verify-totp", {
    headers: { Origin: url },
    data: { code: currentTotp(secret) },
  });
  if (!verify.ok()) {
    throw new Error(`globalSetup: TOTP verification failed (${verify.status()}): ${await verify.text()}`);
  }

  await page.goto(url + "/dashboard", { waitUntil: "domcontentloaded", timeout: 60_000 });
  await page.waitForURL("**/dashboard", { timeout: 60_000 });
}

/** Warm up the dev server before tests. Turbopack compiles each route on first
 *  request, and the SSR HTML streams before the page's chunk is ready, which
 *  delays React hydration by seconds on cold starts. Route compilation is
 *  shared across browser engines, so one visit per route removes the
 *  cold-start race for every project.
 *
 *  Protected routes redirect to /auth/signin when signed out, so we sign in
 *  with the seeded owner first - otherwise only the auth pages would compile. */
export default async function globalSetup(config: FullConfig) {
  const url = config.webServer?.url ?? "http://localhost:3100";
  // Capture the developer's factor before resetOwnerMfa() removes it.
  await snapshotOwnerMfa();
  await resetOwnerMfa();

  const browser = await chromium.launch();
  const page = await browser.newPage();
  // Own address, isolated from the per-test random XFF buckets.
  await page.context().setExtraHTTPHeaders({ "x-forwarded-for": "10.10.0.200" });

  const signedIn = await (async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        await signInAndEnroll(page, url);
        return true;
      } catch (e) {
        // Cold-start hydration race or transient rate limit - retry.
        console.warn(`globalSetup: attempt ${attempt + 1} failed:`, e instanceof Error ? e.message : e);
        await page.context().clearCookies();
      }
    }
    return false;
  })();
  if (!signedIn) {
    throw new Error("globalSetup: could not sign in and enrol the owner's authenticator");
  }

  const routes = [
    "/dashboard",
    "/clients",
    "/clients/new",
    "/quotations",
    "/quotations/new",
    "/invoices",
    "/invoices/new",
    "/credit-notes",
    "/recurring-invoices",
    "/calendar",
    "/workers",
    "/settings",
    "/settings/security",
    "/help",
  ];
  for (const route of routes) {
    try {
      await page.goto(url + route, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.waitForTimeout(300);
    } catch {
      // Route compilation failure shouldn't mask the actual test failures.
    }
  }
  await browser.close();
}
